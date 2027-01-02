import {
  calcPeakFlow, calcRainfallIntensity, calcSimplifiedStorage, MAX_DURATION_MIN, UNCONVERGED_WARNING,
} from './hydrology'
import { calcChannels, MIN_CHANNELS, type ChannelInput, type ChannelSurvey } from './channel'
import type { RainfallCoefficients } from '../standards/rainfall'
import type { DischargeInput, StructureInput } from '../types'
import type { DischargeCalcResult } from './discharge'
import { calcSpillway, type SpillwayResult } from './spillway'
import { calcFloodPoints, floodConditions, isSelected, type FloodPointInput, type FloodResult } from './forestFlood'
import { checkRelease, withReleaseCheck, type ReleaseCondition } from './releaseCheck'
import {
  COMMON_FOREST_RULES, COVERS, FOREST_RUNOFF,
  type DamType, type ForestCover, type ForestRules, type Permeability,
} from '../standards/forest'

export type ForestPhase = 'before' | 'during' | 'after'
export type CoverValues = Record<ForestCover, number>

export interface ForestInput {
  permeability: Permeability
  areas: Record<ForestPhase, CoverValues>         // 地表状態別面積 (ha)
  coefficients: Record<ForestPhase, CoverValues>  // 採用流出係数
  // 下流の流下能力が不足する地点（0 = 該当なし）
  downstreamCapacityM3s: number   // 安全に流下できるピーク流量
  downstreamAreaHa: number        // 地点の集水面積
  downstreamRunoffC: number       // 地点の集水区域の開発前流出係数
  channels: ChannelInput[]        // 下流水路の流下能力計算表（栃木県）
  riverSpecific: number           // 流末の放流河川の比流量 (m³/s/km²)。0 = 未入力
  agreedDischargeM3s: number      // 河川等管理者との協議値（0 = なし）
  floodPoints: FloodPointInput[]  // 水害の防止（計画確率年及び n 年確率）で調べる下流の地点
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
  channels: ChannelSurvey | null  // 下流水路の流下能力計算表。入力がなければ null
  allowableDischargeM3s: number
  allowableBasis: string
  rcMmhr: number
  planStorageM3: number           // 計画確率年の洪水調節容量
  floodStorageM3: number          // n 年確率も含めた洪水調節容量（最大値）
  criticalDurationMin: number
  criticalIntensityMmhr: number
  sedimentAreaHa: number
  sedimentM3: number
  requiredStorageM3: number       // 洪水調節容量 + 堆砂量
  spillway: SpillwayResult | null
  requiredFreeboardM: number
  excavatedNote: string
  planCondition: ReleaseCondition // 計画確率年の判定条件
  flood: FloodResult | null       // 水害の防止。地点の入力がなければ null
  warnings: string[]
}

const zero = (): CoverValues => ({ forest: 0, grass: 0, crop: 0, bare: 0, impervious: 0 })

// 既定の流出係数。開発前は下限、開発中・後は上限を採り、許容放流量・容量とも安全側とする
export function defaultForestCoefficients(p: Permeability): ForestInput['coefficients'] {
  const pick = (i: 0 | 1) =>
    Object.fromEntries(COVERS.map((k) => [k, FOREST_RUNOFF[k][p]?.[i] ?? 0])) as CoverValues
  return { before: pick(0), during: pick(1), after: pick(1) }
}

export function defaultForestInput(): ForestInput {
  return {
    permeability: 'mid',
    areas: { before: zero(), during: zero(), after: zero() },
    coefficients: defaultForestCoefficients('mid'),
    downstreamCapacityM3s: 0, downstreamAreaHa: 0, downstreamRunoffC: 0,
    channels: [], riverSpecific: 0,
    agreedDischargeM3s: 0, floodPoints: [],
    developmentAreaHa: 0, sedimentRate: 400, sedimentYears: 1,
    damType: 'excavated', spillwayWidthM: 3,
  }
}

// 流域面積に応じた単位時間（分）。500haを超える流域は基準表の対象外
export function forestUnitTime(areaHa: number): number | null {
  return areaHa <= 50 ? 10 : areaHa <= 100 ? 20 : areaHa <= 500 ? 30 : null
}

export const sumAreas = (v: CoverValues) => COVERS.reduce((s, k) => s + v[k], 0)

const PHASE_LABELS: Record<ForestPhase, string> = { before: '開発前', during: '開発中', after: '開発後' }

export function calcForest(
  input: ForestInput, rainfall: Record<number, RainfallCoefficients> | undefined, returnPeriod: number,
  rules: ForestRules = COMMON_FOREST_RULES,
): { result: ForestResult | null; errors: string[] } {
  const errors: string[] = []
  const coeff = rainfall?.[returnPeriod]
  if (!rainfall || !coeff) return { result: null, errors: ['降雨強度式の地域または確率年が選択されていません。'] }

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
  const byArea = rules.downstreamByArea
  const downstream = [input.downstreamCapacityM3s, input.downstreamAreaHa, ...(byArea ? [] : [input.downstreamRunoffC])]
  const hasDownstream = downstream.every((v) => v > 0)
  if (!hasDownstream && downstream.some((v) => v > 0)) {
    errors.push(byArea ? '下流地点の流下能力と集水面積は両方とも入力してください。' : '下流地点の流下能力・集水面積・流出係数は3項目とも入力してください。')
  }
  const channels = rules.channelSurvey ? calcChannels(input.channels, input.riverSpecific, area) : { survey: null, errors: [] }
  errors.push(...channels.errors)
  if (input.damType !== 'excavated' && input.spillwayWidthM <= 0) {
    errors.push('余水吐の越流幅を入力してください。')
  }
  const spillwayYears = input.damType === 'excavated' ? null : rules.spillwayReturnPeriods.find((y) => rainfall[y]) ?? null
  if (input.damType !== 'excavated' && spillwayYears === null) {
    errors.push(`選んだ地域は、県の資料に 1/${rules.spillwayReturnPeriods.join('、1/')} 年の降雨強度式がないため、余水吐を計算できません。県に確認した式があれば、「降雨強度式を手入力する」から入力してください。`)
  }
  if (errors.length > 0 || tc === null) return { result: null, errors }

  const composite = (p: ForestPhase) =>
    COVERS.reduce((s, k) => s + input.areas[p][k] * input.coefficients[p][k], 0) / area
  const runoff = { before: composite('before'), during: composite('during'), after: composite('after') }
  const f = Math.max(runoff.during, runoff.after)
  const r = calcRainfallIntensity(tc, coeff)
  const peakBefore = calcPeakFlow(runoff.before, r, area)
  const peakDesign = calcPeakFlow(f, r, area)

  // 水害の防止: 下流の地点ごとに、計画確率年と n 年確率の放流量を求める
  const basin = { areaHa: area, runoffBefore: runoff.before, runoffDesign: f, concentrationTimeMin: tc }
  const flood = calcFloodPoints(input.floodPoints, basin, rainfall, returnPeriod)

  // 許容放流量: 開発前ピーク流量、下流流下能力の按分値、協議値、水害の防止の地点による値の最小
  const downstreamQ = hasDownstream
    ? (input.downstreamCapacityM3s * area * (byArea ? 1 : runoff.before)) / (input.downstreamAreaHa * (byArea ? 1 : input.downstreamRunoffC))
    : null
  const candidates = [{ q: peakBefore, basis: '開発前ピーク流量' }]
  if (downstreamQ !== null) candidates.push({ q: downstreamQ, basis: '下流の流下能力' })
  const { survey } = channels
  if (survey) candidates.push({ q: (survey.specific * area) / 100, basis: `下流の比流量（${survey.governing?.name ?? '放流河川'}）` })
  if (input.agreedDischargeM3s > 0) candidates.push({ q: input.agreedDischargeM3s, basis: '管理者との協議値' })
  for (const p of flood.points.filter(isSelected)) candidates.push({ q: p.planAllowableM3s, basis: `水害の防止（${p.name}）` })
  const allowable = candidates.reduce((m, x) => (x.q < m.q ? x : m))

  const rc = (360 * allowable.q) / (f * area)
  const needsControl = peakDesign > allowable.q + 1e-9
  const storage = needsControl ? calcSimplifiedStorage(coeff, rc, f, area) : { volumeM3: 0, durationMin: tc }

  const sedimentArea = input.developmentAreaHa > 0 ? input.developmentAreaHa : area
  const sediment = sedimentArea * input.sedimentRate * input.sedimentYears
  const planStorage = Math.ceil(storage.volumeM3)
  const conditions = floodConditions(flood.points, basin, rainfall, {
    returnPeriodYears: returnPeriod, allowableM3s: allowable.q, basis: allowable.basis,
  })
  const floodStorage = Math.max(planStorage, ...conditions.slice(1).map((c) => c.storageM3))

  // 余水吐: 200年確率（県により100年確率）ピーク流量の1.2倍（コンクリートダム）、フィルダムはさらに1.2倍
  let spillway: ForestResult['spillway'] = null
  if (spillwayYears !== null) {
    spillway = calcSpillway({
      rainfall, returnPeriod: spillwayYears, concentrationTimeMin: tc, runoff: f, areaHa: area,
      factor: input.damType === 'fill' ? 1.44 : 1.2, widthM: input.spillwayWidthM,
    })
  }

  const warnings: string[] = [...flood.warnings, ...rules.advice(input.damType, sedimentArea, spillwayYears)]
  if (survey && survey.points.length < MIN_CHANNELS) {
    warnings.push(`手引は、下流水路の排水能力が変わる地点を ${MIN_CHANNELS} 箇所以上調べるよう求めている。流下能力計算表の地点は ${survey.points.length} 箇所である。`)
  }
  if ((needsControl && storage.durationMin >= MAX_DURATION_MIN) || conditions.slice(1).some((c) => c.durationMin >= MAX_DURATION_MIN)) {
    warnings.push(UNCONVERGED_WARNING)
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
      downstreamAllowableM3s: downstreamQ, channels: survey,
      allowableDischargeM3s: allowable.q, allowableBasis: allowable.basis,
      rcMmhr: rc, planStorageM3: planStorage, floodStorageM3: floodStorage, criticalDurationMin: storage.durationMin,
      criticalIntensityMmhr: calcRainfallIntensity(storage.durationMin, coeff),
      sedimentAreaHa: sedimentArea, sedimentM3: Math.ceil(sediment - 1e-6),
      requiredStorageM3: floodStorage + Math.ceil(sediment - 1e-6),
      spillway,
      requiredFreeboardM: spillway ? spillway.headM + 0.6 : rules.excavatedFreeboardM,
      excavatedNote: rules.excavatedNote,
      planCondition: conditions[0],
      flood: flood.points.length > 0 ? { points: flood.points, conditions } : null,
      warnings,
    },
  }
}

// 計画確率年と、水害の防止の n 年確率について、最高水位と放流量を判定する
export function checkForestRelease(
  base: DischargeCalcResult, r: ForestResult, structure: StructureInput, discharge: DischargeInput,
): DischargeCalcResult {
  return withReleaseCheck(base, checkRelease({
    conditions: r.flood?.conditions ?? [r.planCondition], sedimentM3: r.sedimentM3, structure, discharge,
    basin: { areaHa: r.basinAreaHa, runoffDesign: r.designRunoff, concentrationTimeMin: r.concentrationTimeMin },
  }))
}

export interface ForestDesign { input: ForestInput; result: ForestResult }
