import type { DamType } from '../standards/forest'
import type { RainfallCoefficients } from '../standards/rainfall'
import {
  FREEBOARD_DAM_M, FREEBOARD_EXCAVATED_M, SPILLWAY_FACTOR,
  type GeneralStandard, type SedimentOption,
} from '../standards/general'
import type { StructureInput } from '../types'
import { calcRequiredStorage, MAX_DURATION_MIN, UNCONVERGED_WARNING } from './hydrology'
import { calcSpillway, type SpillwayResult } from './spillway'

export interface GeneralInput {
  areas: Record<string, number>   // 区分 key → 面積 (ha)
  capRunoff: boolean              // 合成流出係数に上限を適用する
  sedimentOption: string          // '' = 自動
  sedimentYears: number           // 0 = 標準年数
  sedimentAreaHa: number          // 0 = 県の既定の範囲
  pondType: DamType
  spillwayWidthM: number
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
  warnings: string[]
}

export type CheckStatus = 'ok' | 'ng' | 'unconfirmed'
export interface StandardCheck { status: CheckStatus; required: string; note: string }
export interface GeneralChecks { freeboard: StandardCheck; slope: StandardCheck }
export interface GeneralDesign { input: GeneralInput; result: GeneralResult; checks: GeneralChecks }

export const CHECK_LABELS: Record<CheckStatus, string> = { ok: 'OK', ng: 'NG', unconfirmed: '未確認' }

export const defaultGeneralInput = (): GeneralInput => ({
  areas: {}, capRunoff: false, sedimentOption: '', sedimentYears: 0, sedimentAreaHa: 0,
  pondType: 'excavated', spillwayWidthM: 3,
})

export function calcGeneral(p: {
  input: GeneralInput; standard: GeneralStandard
  rainfall: Record<number, RainfallCoefficients> | undefined
  returnPeriod: number; allowableDischargeM3s: number; concentrationTimeMin: number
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

  // 面積による加重平均
  const runoffRaw = standard.surfaces.reduce((s, c, i) => s + c.runoff * areas[i], 0) / area
  const runoff = input.capRunoff && standard.runoffCap !== null ? Math.min(runoffRaw, standard.runoffCap) : runoffRaw

  const flood = calcRequiredStorage({
    basinAreaHa: area, runoffCoefficient: runoff, allowableDischargeM3s: p.allowableDischargeM3s,
    concentrationTimeMin: p.concentrationTimeMin, rainfall: coeff,
  })

  const autoId = standard.autoSediment(areas[0])
  const sediment = standard.sediment.find((s) => s.id === (input.sedimentOption || autoId)) ?? standard.sediment[0]
  const years = sediment.perYear ? input.sedimentYears || sediment.standardYears : 1
  const sedimentArea = input.sedimentAreaHa || (standard.sedimentArea === 'first' ? areas[0] : area)
  const sedimentM3 = Math.ceil(sedimentArea * sediment.rate * years - 1e-6)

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
    if (flood.criticalDurationMin >= MAX_DURATION_MIN) warnings.push(UNCONVERGED_WARNING)
    if (p.allowableDischargeM3s / area < 0.02) {
      warnings.push('許容放流比流量が 0.02 m³/s/ha 未満です。排水に長時間を要するため、容量の割増しを管理者と協議してください。')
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
