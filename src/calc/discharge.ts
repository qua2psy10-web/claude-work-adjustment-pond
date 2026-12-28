import type { DischargeInput, DischargeType } from '../types'
import type { ReleaseCheck } from './releaseCheck'

const GRAVITY = 9.81
const ORIFICE_COEFF = 0.6
export const WEIR_COEFF = 1.6

interface OrificeParams {
  diameterM: number
  count: number
  headM: number
}

// オリフィス放流量 Q = C × A × √(2gH)
export function calcOrificeDischarge(params: OrificeParams): number {
  const { diameterM, count, headM } = params
  const area = Math.PI * Math.pow(diameterM / 2, 2)
  return ORIFICE_COEFF * area * Math.sqrt(2 * GRAVITY * headM) * count
}

interface WeirParams {
  lengthM: number
  headM: number
}

// 越流堰放流量 Q = C × L × H^(3/2)
export function calcWeirDischarge(params: WeirParams): number {
  const { lengthM, headM } = params
  return WEIR_COEFF * lengthM * Math.pow(headM, 1.5)
}

// 池底からの水位 levelM のときの放流量。越流堰の天端は設計水深の 90% の高さとする（calcDischargeResult と同じ想定）
export function calcReleaseAt(input: DischargeInput, waterDepthM: number, levelM: number): number {
  const h = Math.max(0, levelM)
  return (input.type !== 'weir' ? calcOrificeDischarge({ diameterM: input.orificeDiameterM, count: input.orificeCount, headM: h }) : 0)
    + (input.type !== 'orifice' ? calcWeirDischarge({ lengthM: input.weirLengthM, headM: Math.max(0, h - waterDepthM * 0.9) }) : 0)
}

// 水頭 headM で放流量が allowableM3s となる孔径
export const largestOrificeDiameter = (allowableM3s: number, headM: number, count: number): number =>
  Math.sqrt((4 * allowableM3s) / (Math.PI * ORIFICE_COEFF * Math.sqrt(2 * GRAVITY * headM) * count))

interface DischargeCalcInput {
  type: DischargeType
  orificeDiameterM: number
  orificeCount: number
  weirLengthM: number
  waterDepthM: number         // 設計水深（=オリフィス水頭、堰天端は池底から）
  allowableDischargeM3s: number
}

export interface DischargeCalcResult {
  orificeDischargeM3s: number
  weirDischargeM3s: number
  totalDischargeM3s: number
  isDischargeOk: boolean
  // 簡便式のとき: 最高水位と放流量の判定と、設計水深での放流量だけの判定（isDischargeOk は両方を満たす場合だけ true）
  release?: ReleaseCheck
  designDepthOk?: boolean
}

// 厳密計算法では、貯留追跡計算による最大放流量で判定する。確率年ごとに判定するときは、すべて満たす場合だけ OK とする
export function exactDischargeResult({ periods }: { periods: { routing: { maxOutflowM3s: number }; ok: boolean }[] }): DischargeCalcResult {
  const { maxOutflowM3s } = periods[0].routing
  const q = Math.round(maxOutflowM3s * 1000) / 1000
  return {
    orificeDischargeM3s: q, weirDischargeM3s: 0, totalDischargeM3s: q,
    isDischargeOk: periods.every((x) => x.ok),
  }
}

// 雨水排水計画その１では、計画高水位での放流量で判定する
export function plan1DischargeResult({ maxOutflowM3s, allowableM3s }: { maxOutflowM3s: number; allowableM3s: number }): DischargeCalcResult {
  const q = Math.round(maxOutflowM3s * 1000) / 1000
  return { orificeDischargeM3s: q, weirDischargeM3s: 0, totalDischargeM3s: q, isDischargeOk: maxOutflowM3s <= allowableM3s + 1e-9 }
}

export function calcDischargeResult(params: DischargeCalcInput): DischargeCalcResult {
  const { type, orificeDiameterM, orificeCount, weirLengthM, waterDepthM, allowableDischargeM3s } = params

  const orificeQ = (type === 'orifice' || type === 'both')
    ? calcOrificeDischarge({ diameterM: orificeDiameterM, count: orificeCount, headM: waterDepthM })
    : 0

  // 越流堰の水頭は設計水深の10%（堰天端が設計水位より10%低い位置にある想定）
  const weirHead = waterDepthM * 0.1
  const weirQ = (type === 'weir' || type === 'both')
    ? calcWeirDischarge({ lengthM: weirLengthM, headM: weirHead })
    : 0

  const totalQ = orificeQ + weirQ

  return {
    orificeDischargeM3s: Math.round(orificeQ * 1000) / 1000,
    weirDischargeM3s: Math.round(weirQ * 1000) / 1000,
    totalDischargeM3s: Math.round(totalQ * 1000) / 1000,
    isDischargeOk: totalQ <= allowableDischargeM3s,
  }
}
