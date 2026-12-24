import type { DamType } from '../standards/forest'
import type { RainfallCoefficients } from '../standards/rainfall'
import {
  FREEBOARD_DAM_M, FREEBOARD_EXCAVATED_M, SPILLWAY_FACTOR,
  type GeneralStandard, type SedimentOption,
} from '../standards/general'
import type { StructureInput } from '../types'
import { calcPeakFlow, calcRainfallIntensity, calcRequiredStorage, MAX_DURATION_MIN, UNCONVERGED_WARNING } from './hydrology'
import { calcSpillway, type SpillwayResult } from './spillway'
import { calcPoolVolume } from './structure'
import {
  passThrough, rearConcentratedRain, routeStorage, sizeSquareOrifice, type RectOrifice, type RoutingResult,
} from './routing'
import {
  calcInfiltration, defaultInfiltrationInput, infiltrationFlows,
  type InfiltrationInput, type InfiltrationResult, type ZoneFlows,
} from './infiltration'

export interface GeneralInput {
  areas: Record<string, number>   // 区分 key → 面積 (ha)
  capRunoff: boolean              // 合成流出係数に上限を適用する
  sedimentOption: string          // '' = 自動
  sedimentYears: number           // 0 = 標準年数
  sedimentAreaHa: number          // 0 = 県の既定の範囲
  pondType: DamType
  spillwayWidthM: number
  storageMethod: StorageMethod    // 厳密計算法を標準とする県でのみ有効
  orificeWidthM: number           // 幅・高さのどちらかが 0 なら、許容放流量から正方形で自動設定
  orificeHeightM: number
  orificeCount: number
  orificeCoeff: number
  infiltration: InfiltrationInput // 厳密計算法でのみ見込む
}

export type StorageMethod = 'exact' | 'simplified'

// 厳密計算法の計算結果
export interface ExactResult {
  concentrationTimeMin: number
  rain: number[]
  orifice: RectOrifice | null     // null = 洪水調節が不要
  autoSized: boolean
  routing: RoutingResult
  sedimentDepthM: number          // 池底から堆砂面（オリフィス敷高）まで
  highWaterDepthM: number         // 池底から最高水位まで
  peakInflowM3s: number           // 調整池への最大流入量（浸透施設の効果を見込んだ値）
  infiltration: InfiltrationEffect | null
}

export interface InfiltrationEffect {
  design: InfiltrationResult
  flows: ZoneFlows
  floodStorageWithoutM3: number   // 浸透施設を見込まない場合の洪水調節容量
}

export interface GeneralResult {
  basinAreaHa: number
  runoffRaw: number               // 上限を適用する前の合成流出係数
  runoff: number
  peakFlowM3s: number
  floodStorageM3: number
  criticalDurationMin: number
  criticalIntensityMmhr: number
  sediment: SedimentOption
  sedimentYears: number
  sedimentAreaHa: number
  sedimentM3: number
  requiredStorageM3: number       // 洪水調節容量 + 堆砂量
  spillway: SpillwayResult | null
  requiredFreeboardM: number
  exact: ExactResult | null
  warnings: string[]
}

export type CheckStatus = 'ok' | 'ng' | 'unconfirmed'
export interface StandardCheck { status: CheckStatus; required: string; note: string }
export interface GeneralChecks { freeboard: StandardCheck; slope: StandardCheck }
export interface GeneralDesign { input: GeneralInput; result: GeneralResult; checks: GeneralChecks }

export const CHECK_LABELS: Record<CheckStatus, string> = { ok: 'OK', ng: 'NG', unconfirmed: '未確認' }

export const ORIFICE_COEFF_DEFAULT = 0.6

export const defaultGeneralInput = (): GeneralInput => ({
  areas: {}, capRunoff: false, sedimentOption: '', sedimentYears: 0, sedimentAreaHa: 0,
  pondType: 'excavated', spillwayWidthM: 3,
  storageMethod: 'exact', orificeWidthM: 0, orificeHeightM: 0, orificeCount: 1, orificeCoeff: ORIFICE_COEFF_DEFAULT,
  infiltration: defaultInfiltrationInput(),
})

const storageOf = (r: RoutingResult) => Math.max(0, Math.ceil(r.maxVolumeM3 - 1e-6))

function calcExact(p: {
  input: GeneralInput; structure: StructureInput; coeff: RainfallCoefficients
  runoff: number; areaHa: number; tc: number; allowableM3s: number; sedimentM3: number
  infiltration: InfiltrationResult | null
}): ExactResult {
  const { input, structure, tc, runoff, areaHa } = p
  const rain = rearConcentratedRain(p.coeff, tc)
  const zones = p.infiltration && infiltrationFlows(rain, p.infiltration)
  const flows = zones
    ? zones.treated.map((q, i) => q + zones.untreated[i])
    : rain.map((r) => calcPeakFlow(runoff, r, areaHa))
  const peakInflowM3s = Math.max(...flows)
  const base = {
    concentrationTimeMin: tc, rain, peakInflowM3s,
    infiltration: p.infiltration && zones ? {
      design: p.infiltration, flows: zones,
      floodStorageWithoutM3: storageOf(calcExact({ ...p, infiltration: null }).routing),
    } : null,
  }
  const poolVolume = (waterDepthM: number) => calcPoolVolume({ ...structure, waterDepthM })

  // 堆砂量が占める深さ。その上面をオリフィスの敷高とする
  let lo = 0, hi = 1
  while (poolVolume(hi) < p.sedimentM3) hi *= 2
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2
    if (poolVolume(m) < p.sedimentM3) lo = m; else hi = m
  }
  const sedimentDepthM = hi

  if (peakInflowM3s <= p.allowableM3s) {
    return {
      ...base, orifice: null, autoSized: false, sedimentDepthM, highWaterDepthM: sedimentDepthM,
      routing: passThrough(rain, tc, flows),
    }
  }

  const deadM3 = poolVolume(sedimentDepthM)
  const volumeAt = (h: number) => poolVolume(sedimentDepthM + h) - deadM3
  const route = (orifice: RectOrifice, endMin?: number) =>
    routeStorage({ rain, tc, flows, volumeAt, orifice, endMin })
  const count = Math.max(1, Math.round(input.orificeCount))
  const coeff = input.orificeCoeff || ORIFICE_COEFF_DEFAULT
  const autoSized = !(input.orificeWidthM > 0 && input.orificeHeightM > 0)
  const orifice = autoSized
    // 貯留量は流入が終わると減るだけなので、寸法を探す間は流入の終わりまで計算すればよい
    ? sizeSquareOrifice((o) => route(o, (rain.length + 1) * tc), p.allowableM3s, count, coeff)
    : { widthM: input.orificeWidthM, heightM: input.orificeHeightM, count, coeff }
  const routing = route(orifice)
  return { ...base, orifice, autoSized, routing, sedimentDepthM, highWaterDepthM: sedimentDepthM + routing.maxDepthM }
}

export function calcGeneral(p: {
  input: GeneralInput; standard: GeneralStandard
  rainfall: Record<number, RainfallCoefficients> | undefined
  returnPeriod: number; allowableDischargeM3s: number; concentrationTimeMin: number
  structure: StructureInput
}): { result: GeneralResult | null; errors: string[] } {
  const { input, standard } = p
  const coeff = p.rainfall?.[p.returnPeriod]
  if (!p.rainfall || !coeff) return { result: null, errors: ['降雨強度式の地域または確率年が選択されていません。'] }

  const areas = standard.surfaces.map((s) => input.areas[s.key] ?? 0)
  const area = areas[0] + areas[1]
  if (area <= 0) return { result: null, errors: ['流域の面積を入力してください。'] }
  if (input.pondType !== 'excavated' && input.spillwayWidthM <= 0) {
    return { result: null, errors: ['余水吐の越流幅を入力してください。'] }
  }

  const useExact = standard.exactMethod && input.storageMethod === 'exact'
  if (useExact && p.allowableDischargeM3s <= 0) {
    return { result: null, errors: ['厳密計算法では許容放流量が必要です。許容放流量を入力してください。'] }
  }
  if (useExact && (p.structure.bottomWidthM <= 0 || p.structure.poolLengthM <= 0)) {
    return { result: null, errors: ['厳密計算法では池の寸法が必要です。③構造設計で池底幅と池長を入力してください。'] }
  }

  // 面積による加重平均
  const runoffRaw = standard.surfaces.reduce((s, c, i) => s + c.runoff * areas[i], 0) / area
  const runoff = input.capRunoff && standard.runoffCap !== null ? Math.min(runoffRaw, standard.runoffCap) : runoffRaw

  const { result: infiltration, error: infiltrationError, warnings: infiltrationWarnings } = useExact
    ? calcInfiltration(input.infiltration, standard.surfaces, areas, runoff / runoffRaw)
    : { result: null, error: null, warnings: [] }
  if (infiltrationError) return { result: null, errors: [infiltrationError] }

  const simplified = calcRequiredStorage({
    basinAreaHa: area, runoffCoefficient: runoff, allowableDischargeM3s: p.allowableDischargeM3s,
    concentrationTimeMin: p.concentrationTimeMin, rainfall: coeff,
  })

  const autoId = standard.autoSediment(areas[0])
  const sediment = standard.sediment.find((s) => s.id === (input.sedimentOption || autoId)) ?? standard.sediment[0]
  const years = sediment.perYear ? input.sedimentYears || sediment.standardYears : 1
  const sedimentArea = input.sedimentAreaHa || (standard.sedimentArea === 'first' ? areas[0] : area)
  const sedimentM3 = Math.ceil(sedimentArea * sediment.rate * years - 1e-6)

  const exact = useExact ? calcExact({
    input, structure: p.structure, coeff, runoff, areaHa: area, tc: p.concentrationTimeMin,
    allowableM3s: p.allowableDischargeM3s, sedimentM3, infiltration,
  }) : null
  const flood = exact ? {
    ...simplified,
    requiredStorageM3: storageOf(exact.routing),
    criticalDurationMin: Math.round(exact.routing.maxTimeMin),
    rainfallIntensityMmhr: calcRainfallIntensity(p.concentrationTimeMin, coeff),
  } : simplified

  const spillway = input.pondType === 'excavated' ? null : calcSpillway({
    rainfall: p.rainfall, returnPeriod: standard.spillwayReturnPeriod(areas[0]),
    concentrationTimeMin: p.concentrationTimeMin, runoff, areaHa: area,
    factor: SPILLWAY_FACTOR, widthM: input.spillwayWidthM,
  })

  const warnings: string[] = []
  if (p.returnPeriod < standard.standardReturnPeriod) {
    warnings.push(`確率年 1/${p.returnPeriod} 年は県の標準（1/${standard.standardReturnPeriod} 年）より短い設定です。${standard.returnPeriodNote}`)
  }
  if (sediment.id !== autoId && standard.sedimentArea === 'first') {
    warnings.push('堆砂量の区分が開発面積と一致していません。')
  }
  if (sedimentArea > area + 0.0005) warnings.push('堆砂量の対象面積が流域面積を超えています。')
  if (flood.requiredStorageM3 > 0) {
    if (!exact && flood.criticalDurationMin >= MAX_DURATION_MIN) warnings.push(UNCONVERGED_WARNING)
    if (p.allowableDischargeM3s / area < 0.02) {
      warnings.push('許容放流比流量が 0.02 m³/s/ha 未満です。排水に長時間を要するため、容量の割増しを管理者と協議してください。')
    }
  }
  if (standard.exactMethod && !exact) {
    warnings.push('手引の標準は厳密計算法（後方集中型・24時間）です。簡便式の適用の可否を河川管理者と事前に協議してください。')
    if (input.infiltration.enabled) warnings.push('簡便式では浸透施設の効果を見込みません。')
  }
  if (exact) {
    warnings.push(...infiltrationWarnings)
    if (p.concentrationTimeMin < 10) warnings.push('洪水到達時間が 10 分未満です。手引の解説では 10 分を最小値としています。')
    if (exact.highWaterDepthM > p.structure.waterDepthM + 0.005) {
      warnings.push(`最高水位（池底から ${exact.highWaterDepthM.toFixed(2)} m）が設計水深 ${p.structure.waterDepthM.toFixed(2)} m を超えています。③構造設計で池の寸法を見直してください。必要貯留量は池の寸法に応じて再計算されます。`)
    }
    if (exact.orifice && exact.routing.maxOutflowM3s > p.allowableDischargeM3s + 1e-9) {
      warnings.push('最大放流量が許容放流量を超えています。④放流設備でオリフィスの寸法を見直してください。')
    }
  }
  if (spillway && standard.sedimentArea === 'first' && spillway.returnPeriod === 200) {
    warnings.push('開発面積 5ha 以上の余水吐の規定は未確認のため、参考として 1/200 年確率の 1.2 倍で計算しています。')
  }

  return {
    errors: [],
    result: {
      basinAreaHa: area, runoffRaw, runoff, peakFlowM3s: flood.peakFlowM3s,
      floodStorageM3: flood.requiredStorageM3, criticalDurationMin: flood.criticalDurationMin,
      criticalIntensityMmhr: flood.rainfallIntensityMmhr,
      sediment, sedimentYears: years, sedimentAreaHa: sedimentArea, sedimentM3,
      requiredStorageM3: flood.requiredStorageM3 + sedimentM3,
      spillway,
      exact,
      requiredFreeboardM: spillway ? spillway.headM + FREEBOARD_DAM_M : FREEBOARD_EXCAVATED_M,
      warnings,
    },
  }
}

const EPS = 1e-9

// 余裕高・のり面勾配を基準と比較する。県の規定を確認できていない項目は OK とせず「未確認」とする
export function checkGeneral(
  standard: GeneralStandard, pondType: DamType, structure: StructureInput, requiredFreeboardM: number,
): GeneralChecks {
  const enough = structure.freeboardM >= requiredFreeboardM - EPS
  const required = `${requiredFreeboardM.toFixed(2)} m 以上`
  const freeboard: StandardCheck = standard.freeboardConfirmed
    ? { status: enough ? 'ok' : 'ng', required, note: `余裕高 ${structure.freeboardM.toFixed(2)} m` }
    : {
        status: 'unconfirmed', required: `参考 ${required}`,
        note: `県の規定は未確認。千葉県の手引の値を参考にすると${enough ? '満足' : '不足'}（余裕高 ${structure.freeboardM.toFixed(2)} m）`,
      }

  const rule = standard.slope[pondType]
  const slopeNote = standard.slopeNote[pondType]
  let slope: StandardCheck
  if (structure.shape === 'rectangular') {
    slope = { status: 'unconfirmed', required: '－', note: '矩形断面（直壁）のため勾配の比較は対象外。壁体の構造計算が別途必要' }
  } else if (!rule) {
    slope = { status: 'unconfirmed', required: '－', note: slopeNote }
  } else {
    const gentle = structure.slopeRatio >= rule.minRatio - EPS
    slope = {
      status: !gentle ? 'ng' : rule.pondSpecific ? 'ok' : 'unconfirmed',
      required: `1:${Number(rule.minRatio.toFixed(2))} 以上`,
      note: `${rule.source}。${slopeNote}`,
    }
  }
  return { freeboard, slope }
}
