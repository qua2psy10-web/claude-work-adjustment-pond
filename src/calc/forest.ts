import { calcPeakFlow } from './hydrology'
import { WEIR_COEFF } from './discharge'
import {
  COVERS, FOREST_RUNOFF, FOREST_STANDARDS, SPILLWAY_RETURN_PERIOD,
  type DamType, type ForestCover, type ForestRainfallCoefficients, type Permeability,
} from '../standards/forest'

export type ForestPhase = 'before' | 'during' | 'after'
export type CoverValues = Record<ForestCover, number>

export interface ForestInput {
  region: string
  permeability: Permeability
  areas: Record<ForestPhase, CoverValues>         // 地表状態別面積 (ha)
  coefficients: Record<ForestPhase, CoverValues>  // 採用流出係数
  // 下流の流下能力が不足する地点（0 = 該当なし）
  downstreamCapacityM3s: number   // 安全に流下できるピーク流量
  downstreamAreaHa: number        // 地点の集水面積
  downstreamRunoffC: number       // 地点の集水区域の開発前流出係数
  agreedDischargeM3s: number      // 河川等管理者との協議値（0 = なし）
  developmentAreaHa: number       // 開発行為に係る区域面積（0 = 集水区域全体）
  sedimentRate: number            // m³/ha/年
  sedimentYears: number
  damType: DamType
  spillwayWidthM: number
}

export interface ForestResult {
  basinAreaHa: number
  runoff: Record<ForestPhase, number>
  designRunoff: number            // 開発中・開発後の大きい方
  concentrationTimeMin: number
  intensityMmhr: number           // 到達時間における設計雨量強度
  peakBeforeM3s: number
  peakDesignM3s: number
  downstreamAllowableM3s: number | null
  allowableDischargeM3s: number
  allowableBasis: string
  rcMmhr: number
  floodStorageM3: number
  criticalDurationMin: number
  criticalIntensityMmhr: number
  sedimentAreaHa: number
  sedimentM3: number
  requiredStorageM3: number       // 洪水調節容量 + 堆砂量
  spillway: {
    intensityMmhr: number; factor: number; dischargeM3s: number; headM: number
  } | null
  requiredFreeboardM: number
  warnings: string[]
}

const zero = (): CoverValues => ({ forest: 0, grass: 0, crop: 0, bare: 0, impervious: 0 })

// 既定の流出係数。開発前は下限、開発中・後は上限を採り、許容放流量・容量とも安全側とする
export function defaultForestCoefficients(p: Permeability): ForestInput['coefficients'] {
  const pick = (i: 0 | 1) =>
    Object.fromEntries(COVERS.map((k) => [k, FOREST_RUNOFF[k][p]?.[i] ?? 0])) as CoverValues
  return { before: pick(0), during: pick(1), after: pick(1) }
}

export function defaultForestInput(prefecture: string): ForestInput {
  return {
    region: Object.keys(FOREST_STANDARDS[prefecture].regions)[0],
    permeability: 'mid',
    areas: { before: zero(), during: zero(), after: zero() },
    coefficients: defaultForestCoefficients('mid'),
    downstreamCapacityM3s: 0, downstreamAreaHa: 0, downstreamRunoffC: 0,
    agreedDischargeM3s: 0,
    developmentAreaHa: 0, sedimentRate: 400, sedimentYears: 1,
    damType: 'excavated', spillwayWidthM: 3,
  }
}

export function forestIntensity(t: number, { a, b, n }: ForestRainfallCoefficients): number {
  return a / (Math.pow(t, n) + b)
}

// 流域面積に応じた単位時間（分）。500haを超える流域は基準表の対象外
export function forestUnitTime(areaHa: number): number | null {
  return areaHa <= 50 ? 10 : areaHa <= 100 ? 20 : areaHa <= 500 ? 30 : null
}

export const sumAreas = (v: CoverValues) => COVERS.reduce((s, k) => s + v[k], 0)

// 簡便式 V = (ri − rc/2)・60・ti・f・A / 360 [m³]
export function forestStorageAt(
  t: number, coeff: ForestRainfallCoefficients, rc: number, f: number, areaHa: number,
): number {
  return Math.max(0, ((forestIntensity(t, coeff) - rc / 2) * 60 * t * f * areaHa) / 360)
}

export const MAX_DURATION_MIN = 1440

export function calcForestStorage(
  coeff: ForestRainfallCoefficients, rc: number, f: number, areaHa: number,
): { volumeM3: number; durationMin: number } {
  let best = { volumeM3: 0, durationMin: 1 }
  for (let t = 1; t <= MAX_DURATION_MIN; t++) {
    const v = forestStorageAt(t, coeff, rc, f, areaHa)
    if (v > best.volumeM3) best = { volumeM3: v, durationMin: t }
  }
  return best
}

const PHASE_LABELS: Record<ForestPhase, string> = { before: '開発前', during: '開発中', after: '開発後' }

export function calcForest(
  input: ForestInput, prefecture: string, returnPeriod: number,
): { result: ForestResult | null; errors: string[] } {
  const errors: string[] = []
  const rainfall = FOREST_STANDARDS[prefecture]?.regions[input.region]?.rainfall
  const coeff = rainfall?.[returnPeriod]
  if (!coeff) return { result: null, errors: ['降雨強度式の地域または確率年が選択されていません。'] }

  const area = sumAreas(input.areas.before)
  if (area <= 0) return { result: null, errors: ['開発前の地表状態別面積を入力してください。'] }
  const phases: ForestPhase[] = ['before', 'during', 'after']
  for (const p of phases) {
    if (Math.abs(sumAreas(input.areas[p]) - area) > 0.0005) {
      errors.push(`${PHASE_LABELS[p]}の面積合計（${sumAreas(input.areas[p]).toFixed(3)} ha）が開発前（${area.toFixed(3)} ha）と一致しません。`)
    }
    for (const k of COVERS) {
      const f = input.coefficients[p][k]
      if (input.areas[p][k] > 0 && !(f > 0 && f <= 1)) {
        errors.push(`${PHASE_LABELS[p]}の流出係数は 0 を超え 1.0 以下で入力してください。`)
        break
      }
    }
  }
  const tc = forestUnitTime(area)
  if (tc === null) errors.push('流域面積が 500 ha を超えるため、基準の単位時間表を適用できません。')
  const downstream = [input.downstreamCapacityM3s, input.downstreamAreaHa, input.downstreamRunoffC]
  const hasDownstream = downstream.every((v) => v > 0)
  if (!hasDownstream && downstream.some((v) => v > 0)) {
    errors.push('下流地点の流下能力・集水面積・流出係数は3項目とも入力してください。')
  }
  if (input.damType !== 'excavated' && input.spillwayWidthM <= 0) {
    errors.push('余水吐の越流幅を入力してください。')
  }
  if (errors.length > 0 || tc === null) return { result: null, errors }

  const composite = (p: ForestPhase) =>
    COVERS.reduce((s, k) => s + input.areas[p][k] * input.coefficients[p][k], 0) / area
  const runoff = { before: composite('before'), during: composite('during'), after: composite('after') }
  const f = Math.max(runoff.during, runoff.after)
  const r = forestIntensity(tc, coeff)
  const peakBefore = calcPeakFlow(runoff.before, r, area)
  const peakDesign = calcPeakFlow(f, r, area)

  // 許容放流量: 開発前ピーク流量、下流流下能力の按分値、協議値の最小
  const downstreamQ = hasDownstream
    ? (input.downstreamCapacityM3s * area * runoff.before) / (input.downstreamAreaHa * input.downstreamRunoffC)
    : null
  const candidates = [{ q: peakBefore, basis: '開発前ピーク流量' }]
  if (downstreamQ !== null) candidates.push({ q: downstreamQ, basis: '下流の流下能力' })
  if (input.agreedDischargeM3s > 0) candidates.push({ q: input.agreedDischargeM3s, basis: '管理者との協議値' })
  const allowable = candidates.reduce((m, x) => (x.q < m.q ? x : m))

  const rc = (360 * allowable.q) / (f * area)
  const needsControl = peakDesign > allowable.q + 1e-9
  const storage = needsControl ? calcForestStorage(coeff, rc, f, area) : { volumeM3: 0, durationMin: tc }

  const sedimentArea = input.developmentAreaHa > 0 ? input.developmentAreaHa : area
  const sediment = sedimentArea * input.sedimentRate * input.sedimentYears
  const floodStorage = Math.ceil(storage.volumeM3)

  // 余水吐: 200年確率ピーク流量の1.2倍（コンクリートダム）、フィルダムはさらに1.2倍
  let spillway: ForestResult['spillway'] = null
  if (input.damType !== 'excavated') {
    const r200 = forestIntensity(tc, rainfall[SPILLWAY_RETURN_PERIOD])
    const factor = input.damType === 'fill' ? 1.44 : 1.2
    const q = factor * calcPeakFlow(f, r200, area)
    spillway = {
      intensityMmhr: r200, factor, dischargeM3s: q,
      headM: Math.pow(q / (WEIR_COEFF * input.spillwayWidthM), 2 / 3),
    }
  }

  const warnings: string[] = []
  if (needsControl && storage.durationMin >= MAX_DURATION_MIN) {
    warnings.push('必要調節容量が降雨継続時間24時間で最大に達しておらず、簡便式では過小となるおそれがあります。厳密計算法で確認してください。')
  }
  if (needsControl && allowable.q / area < 0.02) {
    warnings.push('許容放流比流量が 0.02 m³/s/ha 未満です。排水に長時間を要するため、容量の割増しを管理者と協議してください。')
  }
  if (area > 0 && input.developmentAreaHa > area + 0.0005) {
    warnings.push('開発行為に係る区域面積が集水区域面積を超えています。')
  }

  return {
    errors: [],
    result: {
      basinAreaHa: area, runoff, designRunoff: f, concentrationTimeMin: tc, intensityMmhr: r,
      peakBeforeM3s: peakBefore, peakDesignM3s: peakDesign,
      downstreamAllowableM3s: downstreamQ,
      allowableDischargeM3s: allowable.q, allowableBasis: allowable.basis,
      rcMmhr: rc, floodStorageM3: floodStorage, criticalDurationMin: storage.durationMin,
      criticalIntensityMmhr: forestIntensity(storage.durationMin, coeff),
      sedimentAreaHa: sedimentArea, sedimentM3: Math.ceil(sediment - 1e-6),
      requiredStorageM3: floodStorage + Math.ceil(sediment - 1e-6),
      spillway,
      requiredFreeboardM: spillway ? spillway.headM + 0.6 : 0.3,
      warnings,
    },
  }
}

export interface ForestDesign { input: ForestInput; result: ForestResult }
