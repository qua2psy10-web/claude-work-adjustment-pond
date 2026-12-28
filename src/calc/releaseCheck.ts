import type { RainfallCoefficients } from '../standards/rainfall'
import type { DischargeInput, StructureInput } from '../types'
import { calcReleaseAt, largestOrificeDiameter, type DischargeCalcResult } from './discharge'
import { calcPeakFlow, calcRainfallIntensity, calcSimplifiedStorage } from './hydrology'
import { calcPoolVolume, depthForVolume } from './structure'

// 簡便式で容量を求めたときの、最高水位と放流量の判定
// 必要貯留量は放流量を許容放流量いっぱいとして求めるため、放流施設がそれより小さいと、実際にたまる量は増える。
// 設計した池と放流施設でつり合う水位を求め、設計水深以下・許容放流量以下となることを確かめる

export interface CheckBasin { areaHa: number; runoffDesign: number; concentrationTimeMin: number }

export interface ReleaseCondition {
  returnPeriodYears: number
  coeff: RainfallCoefficients
  allowableM3s: number
  basis: string                    // 許容放流量を決めた条件
  peakM3s: number                  // 調節池の集水区域の開発中・後のピーク流量
  rcMmhr: number
  storageM3: number                // 簡便式による洪水調節容量
  durationMin: number
}

export function releaseCondition(
  basin: CheckBasin, x: { returnPeriodYears: number; coeff: RainfallCoefficients; allowableM3s: number; basis: string },
): ReleaseCondition {
  const { areaHa, runoffDesign: f, concentrationTimeMin: tc } = basin
  const { volumeM3, durationMin } = requiredVolume(x.coeff, basin, x.allowableM3s)
  return {
    ...x, peakM3s: calcPeakFlow(f, calcRainfallIntensity(tc, x.coeff), areaHa),
    rcMmhr: (360 * x.allowableM3s) / (f * areaHa), storageM3: Math.ceil(volumeM3), durationMin,
  }
}

// 放流量が q のときに必要な調節容量（簡便式）。ピーク流量が q 以下なら 0
function requiredVolume(coeff: RainfallCoefficients, { areaHa, runoffDesign: f, concentrationTimeMin: tc }: CheckBasin, q: number) {
  return calcPeakFlow(f, calcRainfallIntensity(tc, coeff), areaHa) > q + 1e-9
    ? calcSimplifiedStorage(coeff, (360 * q) / (f * areaHa), f, areaHa)
    : { volumeM3: 0, durationMin: tc }
}

export interface PeriodCheck {
  condition: ReleaseCondition
  levelM: number                   // 最高水位（池底から）
  outflowM3s: number               // そのときの放流量
  storageM3: number                // そのときの調節容量（堆砂量を除く）
  dischargeOk: boolean
  levelOk: boolean                 // 設計水深以下
}

export interface ReleaseCheck {
  checks: PeriodCheck[]            // 先頭は計画確率年
  // オリフィスだけの場合に、すべての確率年で条件を満たす孔径
  maxOrificeM: number | null       // 許容放流量以下となる最大の孔径
  minOrificeM: number | null       // 最高水位が設計水深以下となる最小の孔径（堆砂量で池が埋まる場合は null）
}

const LEVEL_TOLERANCE = 0.005

// 同じ池と放流施設で、確率年ごとの最高水位と放流量を求める。
// 水位が高いほど放流量は増え、放流量が増えるほど簡便式の必要容量は減るため、
// 「水位までの容量 = 堆砂量 + その水位の放流量での必要容量」となる水位は1つに決まる
export function checkRelease(p: {
  conditions: ReleaseCondition[]; basin: CheckBasin; sedimentM3: number; structure: StructureInput; discharge: DischargeInput
}): ReleaseCheck | null {
  const { conditions, basin, sedimentM3, structure, discharge } = p
  if (!(conditions[0]?.allowableM3s > 0)) return null   // 許容放流量が未入力
  const H = structure.waterDepthM
  const volumeAt = (waterDepthM: number) => calcPoolVolume({ ...structure, waterDepthM })
  const bottom = depthForVolume(structure, sedimentM3)
  if (bottom === null || !(H > 0)) return null
  const releaseAt = (h: number) => calcReleaseAt(discharge, H, bottom, h)   // オリフィスの敷高は設計堆砂面

  // 池の幅か長さが未入力なら、水位が決まらない
  if (depthForVolume(structure, sedimentM3 + 1) === null) return null

  const checks = conditions.map((condition): PeriodCheck => {
    const need = (q: number) => requiredVolume(condition.coeff, basin, q).volumeM3
    let lo = bottom, hi = depthForVolume(structure, sedimentM3 + need(releaseAt(bottom))) ?? bottom
    for (let i = 0; i < 40 && hi - lo > 1e-6; i++) {
      const mid = (lo + hi) / 2
      if (volumeAt(mid) - sedimentM3 < need(releaseAt(mid))) lo = mid
      else hi = mid
    }
    const outflow = Math.min(releaseAt(hi), condition.peakM3s)
    return {
      condition, levelM: hi, outflowM3s: outflow, storageM3: Math.max(0, Math.ceil(volumeAt(hi) - sedimentM3 - 1e-6)),
      dischargeOk: outflow <= condition.allowableM3s + 1e-6, levelOk: hi <= H + LEVEL_TOLERANCE,
    }
  })
  if (discharge.type !== 'orifice') return { checks, maxOrificeM: null, minOrificeM: null }

  // 許容放流量で必要な容量がたまる水位の放流量が許容放流量以下なら、つり合う放流量も許容放流量以下になる。
  // 計画確率年は、設計水深でも許容放流量以下とする
  const limits = conditions.map((c, i) => {
    if (i > 0 && c.peakM3s <= c.allowableM3s) return Infinity   // 調節しなくても許容放流量以下
    const level = depthForVolume(structure, sedimentM3 + requiredVolume(c.coeff, basin, c.allowableM3s).volumeM3) ?? H
    return largestOrificeDiameter(c.allowableM3s, (i === 0 ? Math.max(H, level) : level) - bottom, discharge.orificeCount)
  })

  // 設計水深までの容量で足りる最小の放流量から、最小の孔径を求める
  const top = H + LEVEL_TOLERANCE
  const room = volumeAt(top) - sedimentM3
  const flows = conditions.map((c) => {
    let lo = 0, hi = c.peakM3s
    for (let i = 0; i < 40 && hi - lo > 1e-7; i++) {
      const mid = (lo + hi) / 2
      if (requiredVolume(c.coeff, basin, mid).volumeM3 > room) lo = mid
      else hi = mid
    }
    return hi
  })
  const smallest = largestOrificeDiameter(Math.max(...flows), top - bottom, discharge.orificeCount)
  const largest = Math.min(...limits)
  return {
    checks,
    maxOrificeM: Number.isFinite(largest) ? Math.floor(largest * 1000 + 1e-6) / 1000 : null,
    minOrificeM: room > 0 && Number.isFinite(smallest) ? Math.ceil(smallest * 1000 - 1e-6) / 1000 : null,
  }
}

export const releaseOk = (r: ReleaseCheck) => r.checks.every((c) => c.dischargeOk && c.levelOk)

// 設計水深での判定に加えて、最高水位と放流量もすべて満たす場合だけ OK とする
export function withReleaseCheck(base: DischargeCalcResult, release: ReleaseCheck | null): DischargeCalcResult {
  return release
    ? { ...base, release, designDepthOk: base.isDischargeOk, isDischargeOk: base.isDischargeOk && releaseOk(release) }
    : base
}
