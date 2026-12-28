import type { DischargeInput, DischargeType } from '../types'
import { circleOrificeDischarge } from './orifice'
import type { ReleaseCheck } from './releaseCheck'

export const ORIFICE_COEFF = 0.6
export const WEIR_COEFF = 1.6

interface OrificeParams {
  diameterM: number
  count: number
  headM: number               // 敷高から水面まで
}

// 円形オリフィスの放流量。水深が 1.8D 以上なら Q = C × A × √(2g(h − D/2))、それより浅いときは堰の式から求める（orifice.ts）
export const calcOrificeDischarge = ({ diameterM, count, headM }: OrificeParams): number =>
  circleOrificeDischarge(diameterM, count, ORIFICE_COEFF, headM)

interface WeirParams {
  lengthM: number
  headM: number
}

// 越流堰放流量 Q = C × L × H^(3/2)
export function calcWeirDischarge(params: WeirParams): number {
  const { lengthM, headM } = params
  return WEIR_COEFF * lengthM * Math.pow(headM, 1.5)
}

// 池底からの水位 levelM のときの放流量。オリフィスの敷高 sillM は設計堆砂面とする。越流堰の天端は設計水深の 90% の高さとする（calcDischargeResult と同じ想定）
export function calcReleaseAt(input: DischargeInput, waterDepthM: number, sillM: number, levelM: number): number {
  const h = Math.max(0, levelM)
  return (input.type !== 'weir' ? calcOrificeDischarge({ diameterM: input.orificeDiameterM, count: input.orificeCount, headM: h - sillM }) : 0)
    + (input.type !== 'orifice' ? calcWeirDischarge({ lengthM: input.weirLengthM, headM: Math.max(0, h - waterDepthM * 0.9) }) : 0)
}

// 敷高からの水深 headM で放流量が allowableM3s となる孔径。水深がなければ孔径では決まらない（Infinity）
export function largestOrificeDiameter(allowableM3s: number, headM: number, count: number): number {
  if (headM <= 0) return Infinity
  const over = (diameterM: number) => calcOrificeDischarge({ diameterM, count, headM }) > allowableM3s
  let lo = 0, hi = 1
  while (!over(hi)) if ((hi *= 2) > 1e4) return Infinity
  for (let i = 0; i < 60 && hi - lo > 1e-9; i++) {
    const mid = (lo + hi) / 2
    if (over(mid)) hi = mid
    else lo = mid
  }
  return lo
}

interface DischargeCalcInput {
  type: DischargeType
  orificeDiameterM: number
  orificeCount: number
  weirLengthM: number
  waterDepthM: number         // 設計水深（池底から）
  sillM: number               // オリフィスの敷高（設計堆砂面、池底から）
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
  const { type, orificeDiameterM, orificeCount, weirLengthM, waterDepthM, sillM, allowableDischargeM3s } = params

  const orificeQ = (type === 'orifice' || type === 'both')
    ? calcOrificeDischarge({ diameterM: orificeDiameterM, count: orificeCount, headM: waterDepthM - sillM })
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
