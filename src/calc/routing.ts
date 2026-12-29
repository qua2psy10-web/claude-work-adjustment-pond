import type { RainfallCoefficients } from '../standards/rainfall'
import { calcRainfallIntensity, MAX_DURATION_MIN } from './hydrology'

// 厳密計算法（後方集中型降雨・合理式連続モデル・貯留追跡計算）
// 出典: 千葉県「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」第5条・第6条、「同 手引の解説」5-2・5-5

const GRAVITY = 9.81
const WEIR_REGIME_COEFF = 1.8
const DRAIN_MIN = MAX_DURATION_MIN     // 雨がやんだ後も追跡する時間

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
  maxOutflowM3s: number   // オリフィスからの放流量
  maxDepthM: number
  maxVolumeM3: number
  maxTimeMin: number
  maxOverflowM3s: number  // 満水後の越流量
  outflow: number[]       // 計算間隔ごとの流出量（越流を含む）
}

// 後方集中型降雨。洪水到達時間 tc ごとの強度を古い順に並べる（降雨継続時間に満たない端数は切り上げる）
export function rearConcentratedRain(coeff: RainfallCoefficients, tc: number, durationMin = MAX_DURATION_MIN): number[] {
  const n = Math.ceil(durationMin / tc - 1e-9)
  const cumulative = (k: number) => (k === 0 ? 0 : k * calcRainfallIntensity(k * tc, coeff))
  return Array.from({ length: n }, (_, i) => cumulative(n - i) - cumulative(n - i - 1))
}

export interface RainfallStep {
  k: number               // 強い順の番号
  t: number               // 継続時間 k・tc (分)
  meanMmhr: number        // 継続時間 t の平均降雨強度 r(t)
  cumulative: number      // k × r(t)
  stepMmhr: number        // k 番目の降雨強度 rk = k・r(k・tc) − (k−1)・r((k−1)・tc)
  endMin: number          // 後方集中型に並べたとき、その降雨が終わる時刻 (分)
}

// 計画降雨を求める途中の値（rearConcentratedRain の結果から、強い順にたどる）
export function rainfallSteps(rain: number[], tc: number): RainfallStep[] {
  let cumulative = 0
  return [...rain].reverse().map((stepMmhr, i) => {
    const k = i + 1
    cumulative += stepMmhr
    return { k, t: k * tc, meanMmhr: cumulative / k, cumulative, stepMmhr, endMin: (rain.length - i) * tc }
  })
}

// オリフィス放流量（手引の解説 5-8 式）
export function rectOrificeDischarge({ widthM: b, heightM: d, count, coeff }: RectOrifice, h: number): number {
  if (h <= 0 || b <= 0 || d <= 0) return 0
  const lo = 1.2 * d, hi = 1.8 * d
  const weir = (x: number) => WEIR_REGIME_COEFF * b * x * Math.sqrt(x)
  const orifice = (x: number) => coeff * d * b * Math.sqrt(2 * GRAVITY * (x - d / 2))
  const q = h <= lo ? weir(h)
    : h >= hi ? orifice(h)
    : weir(lo) + ((orifice(hi) - weir(lo)) * (h - lo)) / (hi - lo)
  return q * count
}

// 洪水到達時間あたりの計算回数（計算間隔は1分以下）
const substeps = (tc: number) => Math.max(1, Math.ceil(tc))

// 計算間隔ごとの流入量。flows は各降雨時間の終わりの合理式流量 (m³/s)
// 各降雨による三角形ハイドログラフ（底辺 2tc）の重ね合わせ = 降雨終了時の流量を直線で結んだもの
export function hydrograph(flows: number[], tc: number, durationMin = MAX_DURATION_MIN): number[] {
  const peaks = [0, ...flows]
  const sub = substeps(tc)
  return Array.from({ length: Math.ceil((durationMin + DRAIN_MIN) / tc) * sub + 1 }, (_, s) => {
    const x = s / sub, i = Math.floor(x + 1e-9)
    const a = peaks[i] ?? 0
    return a + ((peaks[i + 1] ?? 0) - a) * (x - i)
  })
}

const DEPTH_TOLERANCE_M = 1e-12

// 単調に増える g について g(x) = 0 となる x ≧ 0 を求める（g(0) ≦ 0。hi は上端の見当）
// 解をはさむ区間を保ったまま逆2次補間で縮め、補間が使えないときは二分する（Chandrupatla の方法）
function solveIncreasing(g: (x: number) => number, hi: number): number {
  let b = 0, fb = g(0)
  if (fb >= 0) return 0
  let a = hi, fa = g(a)
  while (fa < 0) { b = a; fb = fa; a *= 2; fa = g(a) }
  let c = b, fc = fb, ratio = 0.5
  for (let i = 0; i < 100; i++) {
    const x = a + ratio * (b - a), fx = g(x)
    if (fx > 0 === fa > 0) { c = a; fc = fa } else { c = b; fc = fb; b = a; fb = fa }
    a = x; fa = fx
    const best = Math.abs(fa) < Math.abs(fb) ? a : b
    const limit = DEPTH_TOLERANCE_M / Math.abs(b - a)
    if (fa === 0 || limit > 0.5) return best
    const xi = (a - b) / (c - b), phi = (fa - fb) / (fc - fb)
    ratio = phi * phi < xi && (1 - phi) * (1 - phi) < 1 - xi
      ? (fa / (fb - fa)) * (fc / (fb - fc)) + ((c - a) / (b - a)) * (fa / (fc - fa)) * (fb / (fc - fb))
      : 0.5
    ratio = Math.min(1 - limit, Math.max(limit, ratio))
  }
  return a
}

// 前の時刻の水深とその変化から見当を付け、割線法で g(x) = 0 を求める。水深は少しずつ変わるため、多くは3回ほどで求まる
// 解をはさむ範囲から外れたときや収束しないときは null（solveIncreasing で求め直す）
const guess = { slope: 0 }
function solveNear(g: (x: number) => number, start: number, slope: number): number | null {
  let lo = 0, hi = Infinity, m = slope
  let x = start, fx = g(x)
  for (let i = 0; i < 12; i++) {
    if (fx === 0) { guess.slope = m; return x }
    if (fx > 0) hi = x; else lo = x
    const next = x - fx / m
    if (!(next > lo && next < hi)) return null
    if (Math.abs(next - x) <= DEPTH_TOLERANCE_M) { guess.slope = m; return next }
    const f = g(next)
    const s = (f - fx) / (next - x)
    if (s > 0) m = s
    x = next; fx = f
  }
  return null
}

export function routeStorage(p: {
  rain: number[]; tc: number
  inflow: number[]          // 計算間隔ごとの流入量（hydrograph の値）
  volumeAt: StageVolume
  orifice: RectOrifice | ((depthM: number) => number)   // 関数の場合は、水深 → 放流量
  untilPeak?: boolean       // 貯留量が減るだけになったら打ち切る（寸法を探すとき）
  fullDepthM?: number       // 満水の水深。これを超える分は越流させる
}): RoutingResult {
  const { rain, tc, inflow, volumeAt, orifice, fullDepthM } = p
  const dischargeAt = typeof orifice === 'function' ? orifice : (h: number) => rectOrificeDischarge(orifice, h)
  const sub = substeps(tc)
  const dtSec = (tc / sub) * 60
  // 越流のある浅い貯留は、側溝内で貯留量がほぼ 0 となり中央差分では振動するため、後退差分で解く
  const theta = fullDepthM === undefined ? 0.5 : 1
  let h = 0, v = 0, qi = 0, qo = 0, before = 0, slope = 0
  const rows: RoutingRow[] = [{ t: 0, rainMmhr: 0, inflowM3s: 0, outflowM3s: 0, depthM: 0, volumeM3: 0 }]
  const max = { maxOutflowM3s: 0, maxDepthM: 0, maxVolumeM3: 0, maxTimeMin: 0, maxOverflowM3s: 0 }
  const outflow = [0]

  for (let s = 1; s < inflow.length; s++) {
    const t = (s * tc) / sub
    const qiNext = inflow[s]
    // 連続式の中央差分: V' + Δt/2・Qo(H') = V + Δt・(Qi の平均) − Δt/2・Qo(H)
    const rhs = Math.max(0, v + dtSec * ((qi + qiNext) / 2 - (1 - theta) * qo))
    const g = (x: number) => volumeAt(x) + theta * dtSec * dischargeAt(x) - rhs
    const expected = 2 * h - before
    const near = slope > 0 && expected > 0 ? solveNear(g, expected, slope) : null
    before = h
    if (near === null) {
      h = solveIncreasing(g, Math.max(0.1, h * 1.1))
      const d = Math.max(1e-6, h * 1e-4)
      slope = (g(h + d) - g(h)) / d
    } else {
      h = near
      slope = guess.slope
    }
    let overflow = 0
    if (fullDepthM !== undefined && h > fullDepthM) {
      h = fullDepthM
      overflow = -g(h) / dtSec
    }
    v = volumeAt(h); qo = dischargeAt(h); qi = qiNext
    outflow.push(qo + overflow)
    max.maxOverflowM3s = Math.max(max.maxOverflowM3s, overflow)
    // 側溝内だけを流れる間は貯留量が 0 のままなので、放流量と水深は貯留量と別に判定する
    if (h > max.maxDepthM) Object.assign(max, { maxOutflowM3s: qo, maxDepthM: h })
    if (v > max.maxVolumeM3) Object.assign(max, { maxVolumeM3: v, maxTimeMin: t })
    if (s % sub === 0) {
      rows.push({ t, rainMmhr: rain[s / sub - 1] ?? 0, inflowM3s: qi, outflowM3s: qo + overflow, depthM: h, volumeM3: v })
    }
    if (p.untilPeak && t >= (rain.length + 1) * tc - 1e-9 && qo >= qi) break
  }
  return { rows, ...max, outflow }
}

// 貯留浸透モデル（手引の解説 5-3(3)）。放流口がなく、浸透だけで排水する施設の追跡計算
//   満杯まで: dS/dt = Qi − Q(H)　　満杯後: Qo = Qi − Q
export function routeInfiltrationStorage(p: {
  rain: number[]; tc: number
  inflow: number[]
  capacityM3: number
  depthAt: (volumeM3: number) => number
  infiltrationAt: (depthM: number) => number    // 湛水深 → 浸透量 (m³/s)
}): { routing: RoutingResult; infiltrationRows: number[]; maxInfiltrationM3s: number } {
  const { rain, tc, inflow, capacityM3: full, depthAt } = p
  const sub = substeps(tc)
  const dtSec = (tc / sub) * 60
  const q = (v: number) => p.infiltrationAt(depthAt(v))
  const clamp = (v: number) => Math.min(full, Math.max(0, v))
  const rows: RoutingRow[] = [{ t: 0, rainMmhr: 0, inflowM3s: 0, outflowM3s: 0, depthM: 0, volumeM3: 0 }]
  const infiltrationRows = [0]
  const outflow = [0]
  const max = { maxOutflowM3s: 0, maxDepthM: 0, maxVolumeM3: 0, maxTimeMin: 0, maxOverflowM3s: 0 }
  let v = 0, maxInfiltrationM3s = 0

  for (let s = 1; s < inflow.length; s++) {
    const t = (s * tc) / sub
    const qi = (inflow[s - 1] + inflow[s]) / 2
    const capacity = (q(v) + q(clamp(v + dtSec * (qi - q(v))))) / 2
    const raw = v + dtSec * (qi - capacity)
    const next = clamp(raw)
    const infiltrated = raw < 0 ? qi + v / dtSec : capacity      // たまっている分より多くは浸透しない
    const overflow = v >= full && next >= full ? Math.max(0, inflow[s] - q(full)) : Math.max(0, raw - full) / dtSec
    v = next
    outflow.push(overflow)
    maxInfiltrationM3s = Math.max(maxInfiltrationM3s, infiltrated)
    max.maxOverflowM3s = Math.max(max.maxOverflowM3s, overflow)
    if (v > max.maxVolumeM3) Object.assign(max, { maxVolumeM3: v, maxDepthM: depthAt(v), maxTimeMin: t })
    if (s % sub === 0) {
      rows.push({ t, rainMmhr: rain[s / sub - 1] ?? 0, inflowM3s: inflow[s], outflowM3s: overflow, depthM: depthAt(v), volumeM3: v })
      infiltrationRows.push(infiltrated)
    }
  }
  return { routing: { rows, ...max, outflow }, infiltrationRows, maxInfiltrationM3s }
}

// 調節が不要な場合（流入量がそのまま流れる）の時系列
export function passThrough(rain: number[], tc: number, inflow: number[]): RoutingResult {
  const sub = substeps(tc)
  const rows = Array.from({ length: rain.length + 2 }, (_, i) => {
    const q = inflow[i * sub]
    return { t: i * tc, rainMmhr: rain[i - 1] ?? 0, inflowM3s: q, outflowM3s: q, depthM: 0, volumeM3: 0 }
  })
  return {
    rows, maxOutflowM3s: Math.max(...inflow), maxDepthM: 0, maxVolumeM3: 0, maxTimeMin: rain.length * tc,
    maxOverflowM3s: 0, outflow: inflow,
  }
}

const MAX_ORIFICE_M = 5

// 放流量の最大値が許容放流量以下となる最大の正方形オリフィス（1mm 単位で切り捨て）
export function sizeSquareOrifice(
  route: (o: RectOrifice) => RoutingResult, allowableM3s: number, count: number, coeff: number,
): RectOrifice {
  const size = largestSize(MAX_ORIFICE_M * 1000, orificeGuessMm(allowableM3s, count), (mm) =>
    route({ widthM: mm / 1000, heightM: mm / 1000, count, coeff }).maxOutflowM3s / allowableM3s) / 1000
  return { widthM: size, heightM: size, count, coeff }
}

// 水深 1.5 m ほどで流量 q を流す寸法。探し始めの見当に使う
export const orificeGuessMm = (qM3s: number, count: number) => Math.sqrt(qM3s / count / 3.3) * 1000

// 比率（最大放流量 / 許容放流量）が 1 以下となる最大の寸法 (mm、maxMm 未満)。寸法が大きいほど比率も大きいものとする
// 流量が寸法のべき乗にほぼ比例することを使って次に調べる寸法を選ぶ。結果は二分法と同じになる
export function largestSize(maxMm: number, startMm: number, ratioOf: (mm: number) => number): number {
  let lo = 0, hi = maxMm, power = 2, target = startMm
  let known: { x: number; y: number } | null = null       // 直前に調べた寸法と比率の対数
  for (let i = 0; hi - lo > 1; i++) {
    const mm = i < 10 && Number.isFinite(target)
      ? Math.min(hi - 1, Math.max(lo + 1, Math.floor(target)))
      : Math.floor((lo + hi) / 2)
    const ratio = ratioOf(mm)
    if (ratio <= 1) lo = mm; else hi = mm
    const x = Math.log(mm), y = Math.log(ratio)
    if (known && x !== known.x) power = Math.min(4, Math.max(0.3, (y - known.y) / (x - known.x) || 2))
    known = { x, y }
    target = mm * Math.exp(-y / power)
  }
  return lo
}
