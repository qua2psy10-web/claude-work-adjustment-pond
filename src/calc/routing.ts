import type { RainfallCoefficients } from '../standards/rainfall'
import { calcPeakFlow, calcRainfallIntensity, MAX_DURATION_MIN } from './hydrology'

// 厳密計算法（後方集中型降雨・合理式連続モデル・貯留追跡計算）
// 出典: 千葉県「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」第5条・第6条、「同 手引の解説」5-2・5-5

const GRAVITY = 9.81
const WEIR_REGIME_COEFF = 1.8
const END_MIN = 2 * MAX_DURATION_MIN

export interface RectOrifice { widthM: number; heightM: number; count: number; coeff: number }

// 水深 H（オリフィス敷高から）→ 貯留容量
export type StageVolume = (depthM: number) => number

export interface RoutingRow {
  t: number               // 時刻 (分)
  rainMmhr: number        // 時刻 t に終わる降雨時間の強度
  inflowM3s: number
  outflowM3s: number
  depthM: number
  volumeM3: number
}

export interface RoutingResult {
  rows: RoutingRow[]      // 洪水到達時間ごとの値
  maxOutflowM3s: number
  maxDepthM: number
  maxVolumeM3: number
  maxTimeMin: number
}

// 後方集中型降雨。洪水到達時間 tc ごとの強度を古い順に並べる（24時間に満たない端数は切り上げる）
export function rearConcentratedRain(coeff: RainfallCoefficients, tc: number): number[] {
  const n = Math.ceil(MAX_DURATION_MIN / tc - 1e-9)
  const cumulative = (k: number) => (k === 0 ? 0 : k * calcRainfallIntensity(k * tc, coeff))
  return Array.from({ length: n }, (_, i) => cumulative(n - i) - cumulative(n - i - 1))
}

// オリフィス放流量（手引の解説 5-8 式）
export function rectOrificeDischarge({ widthM: b, heightM: d, count, coeff }: RectOrifice, h: number): number {
  if (h <= 0 || b <= 0 || d <= 0) return 0
  const weir = (x: number) => WEIR_REGIME_COEFF * b * Math.pow(x, 1.5)
  const orifice = (x: number) => coeff * d * b * Math.sqrt(2 * GRAVITY * (x - d / 2))
  const lo = 1.2 * d, hi = 1.8 * d
  const q = h <= lo ? weir(h)
    : h >= hi ? orifice(h)
    : weir(lo) + ((orifice(hi) - weir(lo)) * (h - lo)) / (hi - lo)
  return q * count
}

export function routeStorage(p: {
  rain: number[]; tc: number; runoff: number; areaHa: number
  volumeAt: StageVolume; orifice: RectOrifice
  endMin?: number
}): RoutingResult {
  const { rain, tc, volumeAt, orifice } = p
  // 各降雨による三角形ハイドログラフ（底辺 2tc）の重ね合わせ = 降雨終了時の合理式流量を直線で結んだもの
  const peaks = [0, ...rain.map((r) => calcPeakFlow(p.runoff, r, p.areaHa))]
  const inflowAt = (t: number) => {
    const x = t / tc, i = Math.floor(x + 1e-9)
    const a = peaks[i] ?? 0
    return a + ((peaks[i + 1] ?? 0) - a) * (x - i)
  }

  const sub = Math.max(1, Math.ceil(tc))      // 計算間隔は1分以下
  const dtSec = (tc / sub) * 60
  const steps = Math.ceil((p.endMin ?? END_MIN) / tc) * sub
  let h = 0, v = 0, qi = 0, qo = 0
  const rows: RoutingRow[] = [{ t: 0, rainMmhr: 0, inflowM3s: 0, outflowM3s: 0, depthM: 0, volumeM3: 0 }]
  const max = { maxOutflowM3s: 0, maxDepthM: 0, maxVolumeM3: 0, maxTimeMin: 0 }

  for (let s = 1; s <= steps; s++) {
    const t = (s * tc) / sub
    const qiNext = inflowAt(t)
    // 連続式の中央差分: V' + Δt/2・Qo(H') = V + Δt・(Qi の平均) − Δt/2・Qo(H)
    const rhs = Math.max(0, v + dtSec * ((qi + qiNext) / 2 - qo / 2))
    const g = (x: number) => volumeAt(x) + (dtSec / 2) * rectOrificeDischarge(orifice, x) - rhs
    let lo = 0, hi = Math.max(0.1, h * 1.1)
    while (g(hi) < 0) { lo = hi; hi *= 2 }
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2
      if (g(m) < 0) lo = m; else hi = m
    }
    h = (lo + hi) / 2
    v = volumeAt(h); qo = rectOrificeDischarge(orifice, h); qi = qiNext
    if (v > max.maxVolumeM3) Object.assign(max, { maxOutflowM3s: qo, maxDepthM: h, maxVolumeM3: v, maxTimeMin: t })
    if (s % sub === 0) {
      rows.push({ t, rainMmhr: rain[s / sub - 1] ?? 0, inflowM3s: qi, outflowM3s: qo, depthM: h, volumeM3: v })
    }
  }
  return { rows, ...max }
}

// 調節が不要な場合（流入量がそのまま流れる）の時系列
export function passThrough(rain: number[], tc: number, runoff: number, areaHa: number): RoutingResult {
  const rows = [0, ...rain, 0].map((r, i) => {
    const q = calcPeakFlow(runoff, r, areaHa)
    return { t: i * tc, rainMmhr: r, inflowM3s: q, outflowM3s: q, depthM: 0, volumeM3: 0 }
  })
  return { rows, maxOutflowM3s: Math.max(...rows.map((r) => r.outflowM3s)), maxDepthM: 0, maxVolumeM3: 0, maxTimeMin: rain.length * tc }
}

const MAX_ORIFICE_M = 5

// 放流量の最大値が許容放流量以下となる最大の正方形オリフィス（1mm 単位で切り捨て）
export function sizeSquareOrifice(
  route: (o: RectOrifice) => RoutingResult, allowableM3s: number, count: number, coeff: number,
): RectOrifice {
  let lo = 0, hi = MAX_ORIFICE_M * 1000
  while (hi - lo > 1) {
    const mm = Math.floor((lo + hi) / 2)
    const size = mm / 1000
    if (route({ widthM: size, heightM: size, count, coeff }).maxOutflowM3s <= allowableM3s) lo = mm
    else hi = mm
  }
  return { widthM: lo / 1000, heightM: lo / 1000, count, coeff }
}
