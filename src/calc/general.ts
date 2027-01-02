import type { DamType } from '../standards/forest'
import type { RainfallCoefficients } from '../standards/rainfall'
import {
  FREEBOARD_EXCAVATED_M, SPILLWAY_FACTOR,
  type FillMaterial, type GeneralStandard, type SedimentOption,
} from '../standards/general'
import type { DischargeInput, StructureInput } from '../types'
import type { DischargeCalcResult } from './discharge'
import { calcPeakFlow, calcRainfallIntensity, calcRequiredStorage, MAX_DURATION_MIN, UNCONVERGED_WARNING, CONCENTRATION_TIME_ERROR, validConcentrationTime } from './hydrology'
import { calcSpillway, type SpillwayResult } from './spillway'
import { checkRelease, releaseCondition, withReleaseCheck, type ReleaseCondition } from './releaseCheck'
import { poolErrors } from './stages'
import { poolVolumeFn } from './structure'
import { calcPlan1, type Plan1Result } from './plan1'
import { planArticle10, type Article10Plan } from './article10'
import {
  hydrograph, orificeGuessMm, passThrough, rearConcentratedRain, routeStorage, type RoutingResult,
} from './routing'
import {
  calcInfiltration, defaultInfiltrationInput, infiltrationFlows,
  type InfiltrationInput, type InfiltrationResult, type ZoneFlows,
} from './infiltration'
import {
  MIN_ORIFICE_M, dischargeFn, resolveUpperOrifices, sizeLowestOrifice, sizeUpperOrifice,
  type OrificeShape, type PondOrifice, type UpperOrificeInput,
} from './orifice'
import { calcGravel, defaultGravelInput, gravelMissing, type GravelInput, type GravelResult } from './gravel'
import { calcOnsite, defaultOnsiteInput, onsiteMissing, type OnsiteInput, type OnsiteResult } from './onsite'

export interface GeneralInput {
  areas: Record<string, number>   // 区分 key → 面積 (ha)
  capRunoff: boolean              // 合成流出係数に上限を適用する
  sedimentOption: string          // '' = 自動
  sedimentYears: number           // 0 = 標準年数
  sedimentAreaHa: number          // 0 = 県の既定の範囲
  pondType: DamType
  spillwayWidthM: number
  fillMaterial: string            // 堤体の土質。'' = 未選択（勾配を土質で定める県だけで使う）
  storageMethod: StorageMethod    // 厳密計算法を標準とする県でのみ有効
  article10: boolean              // 茨城県の技術基準 第10条で計算する（false = 第11条の簡便式）
  preConcentrationTimeMin: number // 開発前の洪水到達時間。第10条だけで使う
  plan1Area: string               // その１の区域。'' = 未選択
  orificeShape: OrificeShape      // 1段目（最下段）。敷高は設計堆砂面
  orificeDiameterM: number        // 円形の内径。0 = 許容放流量から自動設定
  orificeWidthM: number           // 矩形の幅・高さのどちらかが 0 なら、許容放流量から正方形で自動設定
  orificeHeightM: number
  orificeCount: number
  orificeCoeff: number
  upperOrifices: UpperOrificeInput[] // 2段目以上
  extraPeriods: PeriodAllowable[] // 計画確率年に加えて判定する、短い確率年の許容放流量
  infiltration: InfiltrationInput // 厳密計算法でのみ見込む
  onsite: OnsiteInput             // 同上
  gravel: GravelInput             // 同上（砕石空隙貯留浸透施設）
}

// plan1 = 千葉県の雨水排水計画その１（地域別の1ha当たりの容量）
export type StorageMethod = 'exact' | 'simplified' | 'plan1'

// 確率年ごとの許容放流量
export interface PeriodAllowable { returnPeriodYears: number; allowableM3s: number }
export const MAX_EXTRA_PERIODS = 3

// 確率年ごとの貯留追跡計算の結果
export interface PeriodResult extends PeriodAllowable {
  coeff: RainfallCoefficients
  rain: number[]
  peakInflowM3s: number
  routing: RoutingResult
  highWaterDepthM: number         // 池底から
  ok: boolean                     // 最大放流量が許容放流量以下
}

// 厳密計算法の計算結果
export interface ExactResult {
  concentrationTimeMin: number
  rain: number[]
  flows: number[]                 // 降雨時間ごとの流出量（浸透施設の効果を見込み、オンサイト貯留・砕石空隙貯留の前の値）
  orifices: PondOrifice[]         // 1段目から順。空 = 洪水調節が不要
  orificeWarnings: string[]
  autoSized: boolean              // 1段目の寸法を自動設定した
  upperAuto: { sill: boolean; size: boolean } | null   // 2段目の敷高・寸法を自動設定した（第10条）
  durationHours: number           // 降雨継続時間
  routing: RoutingResult
  sedimentDepthM: number          // 池底から堆砂面（オリフィス敷高）まで
  highWaterDepthM: number         // 池底から最高水位まで（計画確率年）
  peakInflowM3s: number           // 調整池への最大流入量（浸透施設とオンサイト貯留施設の効果を見込んだ値）
  infiltration: InfiltrationEffect | null
  onsite: OnsiteEffect | null
  gravel: GravelEffect | null
  directFlows: number[]           // 調整池へ直接流入する区域の流出量
  periods: PeriodResult[]         // 判定した確率年（長い順）。先頭は計画確率年
  middle: PeriodResult[]          // 第10条の間の確率年（長い順）。許容値は開発前のピーク流量
  governing: PeriodResult         // 貯留量が最も大きい確率年。洪水調節容量と最高水位の判定に使う（通常は計画確率年）
}

export interface InfiltrationZone {
  onsite: boolean                 // オンサイト貯留施設の集水区域
  design: InfiltrationResult
  flows: ZoneFlows
}

export interface InfiltrationEffect {
  zones: InfiltrationZone[]
  floodStorageWithoutM3: number   // 流出抑制施設を見込まない場合の洪水調節容量
  floodStorageWithM3: number      // 浸透施設だけを見込んだ場合の洪水調節容量
}

export interface OnsiteEffect {
  design: OnsiteResult
  peakInflowWithoutM3s: number    // オンサイト貯留施設がない場合
  floodStorageWithoutM3: number
}

export interface GravelEffect {
  design: GravelResult
  flows: number[]                 // 集水区域の流出量
  peakInflowWithoutM3s: number    // 砕石空隙貯留浸透施設がない場合
  floodStorageWithoutM3: number
}

// 出典をつけた余水吐の計算
export interface SpillwayCase extends SpillwayResult { source: string }

const largerSpillway = (cases: SpillwayCase[]) => cases.reduce((a, b) => (b.dischargeM3s > a.dischargeM3s ? b : a))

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
  spillway: SpillwayResult | null              // 判定に使う余水吐の計算。規模が2つある場合は大きいほう
  spillwayCases: SpillwayCase[]                // 県の資料で規模が食い違う場合の、両方の計算。1つの場合は空
  requiredFreeboardM: number
  exact: ExactResult | null
  article10: Article10Plan | null
  plan1: Plan1Result | null
  concentrationTimeMin: number
  condition: ReleaseCondition | null   // 簡便式で最高水位と放流量を判定する条件（厳密計算法と雨水排水計画その１では null）
  warnings: string[]
}

// none = 県の資料に数値の規定がない
export type CheckStatus = 'ok' | 'ng' | 'unconfirmed' | 'none'
export interface StandardCheck { status: CheckStatus; required: string; note: string }
export interface GeneralChecks { freeboard: StandardCheck; slope: StandardCheck }
export interface GeneralDesign { input: GeneralInput; result: GeneralResult; checks: GeneralChecks }

export const CHECK_LABELS: Record<CheckStatus, string> = { ok: 'OK', ng: 'NG', unconfirmed: '未確認', none: '規定なし' }

export const ORIFICE_COEFF_DEFAULT = 0.6

export const defaultGeneralInput = (): GeneralInput => ({
  areas: {}, capRunoff: false, sedimentOption: '', sedimentYears: 0, sedimentAreaHa: 0,
  pondType: 'excavated', fillMaterial: '', spillwayWidthM: 3,
  storageMethod: 'exact', article10: false, preConcentrationTimeMin: 0, plan1Area: '', orificeShape: 'rect', orificeDiameterM: 0, orificeWidthM: 0, orificeHeightM: 0,
  orificeCount: 1, orificeCoeff: ORIFICE_COEFF_DEFAULT, upperOrifices: [], extraPeriods: [],
  infiltration: defaultInfiltrationInput(),
  onsite: defaultOnsiteInput(),
  gravel: defaultGravelInput(),
})

export const storageOf = (r: RoutingResult) => Math.max(0, Math.ceil(r.maxVolumeM3 - 1e-6))
const maxStorageOf = (routings: RoutingResult[]) => Math.max(...routings.map(storageOf))

// 集水区域。浸透施設があるときは、処理区域と無処理区域に分けて流量を求める
interface Zone { areaHa: number; runoff: number; infiltration: InfiltrationResult | null }

function zoneRunoff(rain: number[], z: Zone): { flows: number[]; split: ZoneFlows | null } {
  const split = z.infiltration && infiltrationFlows(rain, z.infiltration)
  return {
    split,
    flows: split ? split.treated.map((q, i) => q + split.untreated[i]) : rain.map((r) => calcPeakFlow(z.runoff, r, z.areaHa)),
  }
}

const add = (a: number[], b: number[]) => a.map((x, i) => x + b[i])

// 追加の確率年のうち、計算できるものを長い順に並べる
function resolvePeriods(
  inputs: PeriodAllowable[], rainfall: Record<number, RainfallCoefficients>, planYears: number,
): { periods: (PeriodAllowable & { coeff: RainfallCoefficients })[]; warnings: string[] } {
  const periods: (PeriodAllowable & { coeff: RainfallCoefficients })[] = [], warnings: string[] = []
  for (const x of inputs) {
    const name = `1/${x.returnPeriodYears} 年確率`
    const coeff = rainfall[x.returnPeriodYears]
    if (!coeff) {
      warnings.push(`${name}の降雨強度式がないため、確率年ごとの判定に含めていません。`)
    } else if (x.returnPeriodYears >= planYears) {
      warnings.push(`${name}は計画確率年（1/${planYears} 年）より短くないため、確率年ごとの判定に含めていません。`)
    } else if (periods.some((y) => y.returnPeriodYears === x.returnPeriodYears)) {
      warnings.push(`${name}が重複しています。先に入力した許容放流量で判定しています。`)
    } else if (x.allowableM3s <= 0) {
      warnings.push(`${name}の許容放流量が未入力のため、判定していません。`)
    } else {
      periods.push({ ...x, coeff })
    }
  }
  return { periods: periods.sort((a, b) => b.returnPeriodYears - a.returnPeriodYears), warnings }
}

type PondShape = Pick<StructureInput, 'shape' | 'bottomWidthM' | 'poolLengthM' | 'slopeRatio' | 'stages'>

interface ExactParams {
  input: Omit<GeneralInput, 'pondType' | 'spillwayWidthM'>
  structure: PondShape
  periods: (PeriodAllowable & { coeff: RainfallCoefficients })[]   // 先頭は計画確率年
  middle: (PeriodAllowable & { coeff: RainfallCoefficients })[]    // 第10条の間の確率年
  article10: boolean
  durationHours: number
  runoff: number; areaHa: number; tc: number; sedimentM3: number
  direct: Zone                  // 調整池へ直接流入する区域
  onsite: Zone | null           // オンサイト貯留施設を経由する区域
  gravel: Zone | null           // 砕石空隙貯留浸透施設を経由する区域
}

// 直前と同じ条件なら計算し直さない。余裕高や設計水深、余水吐の幅など、追跡計算に関係しない入力を変えたときに待たせないため
let lastExact: { key: string; result: ExactResult } | null = null
function calcExactCached({ input, structure, ...rest }: Omit<ExactParams, 'input' | 'structure'> & { input: GeneralInput; structure: StructureInput }): ExactResult {
  // 関係しない項目は型の上でも渡さず、calcExact で使えないようにする
  const { pondType: _pondType, spillwayWidthM: _spillwayWidthM, ...used } = input
  const { shape, bottomWidthM, poolLengthM, slopeRatio, stages } = structure
  const params: ExactParams = { input: used, structure: { shape, bottomWidthM, poolLengthM, slopeRatio, stages }, ...rest }
  const key = JSON.stringify(params)
  if (lastExact?.key !== key) lastExact = { key, result: calcExact(params) }
  return lastExact.result
}

function calcExact(p: ExactParams): ExactResult {
  const { input, structure, tc, runoff, areaHa } = p
  const periods = [...p.periods, ...p.middle]
  const durationMin = p.durationHours * 60
  const hydro = (flows: number[]) => hydrograph(flows, tc, durationMin)
  const poolVolume = poolVolumeFn(structure)

  // 堆砂量が占める深さ。その上面をオリフィスの敷高とする
  let lo = 0, hi = 1
  while (poolVolume(hi) < p.sedimentM3) hi *= 2
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2
    if (poolVolume(m) < p.sedimentM3) lo = m; else hi = m
  }
  const sedimentDepthM = hi
  const deadM3 = poolVolume(sedimentDepthM)
  const volumeAt = (h: number) => poolVolume(sedimentDepthM + h) - deadM3
  const count = Math.max(1, Math.round(input.orificeCount))
  const coeff = input.orificeCoeff || ORIFICE_COEFF_DEFAULT
  const circle = input.orificeShape === 'circle'
  const [widthM, heightM] = circle ? [input.orificeDiameterM, input.orificeDiameterM] : [input.orificeWidthM, input.orificeHeightM]
  const manual = widthM > 0 && heightM > 0
  // 第10条では、2段目の空欄（敷高・寸法）を自動で決める
  const first = p.article10 ? input.upperOrifices[0] : undefined
  const blankSize = first !== undefined && (first.shape === 'circle' ? first.diameterM <= 0 : first.widthM <= 0 || first.heightM <= 0)
  const autoUpper = first && (blankSize || first.sillM <= 0) ? { input: first, sill: first.sillM <= 0, size: blankSize } : null
  const upper = resolveUpperOrifices(input.upperOrifices, sedimentDepthM, ORIFICE_COEFF_DEFAULT)
  const lowest = (w: number, h: number): PondOrifice =>
    ({ stage: 1, shape: input.orificeShape, widthM: w, heightM: h, count, coeff, sillM: sedimentDepthM })

  // 確率年ごとの降雨と、区域ごとの流出量
  const specificDischarge = periods[0].allowableM3s / areaHa
  const storms = periods.map(({ coeff: c }) => {
    const rain = rearConcentratedRain(c, tc, durationMin)
    return {
      rain, direct: zoneRunoff(rain, p.direct),
      onsite: p.onsite && zoneRunoff(rain, p.onsite), gravel: p.gravel && zoneRunoff(rain, p.gravel),
    }
  })
  type Storm = (typeof storms)[number]
  const onsiteOf = (s: Storm, facility: OnsiteInput) => (p.onsite && s.onsite ? calcOnsite({
    input: facility, areaHa: p.onsite.areaHa, runoff: p.onsite.runoff,
    rain: s.rain, tc, inflow: hydrograph(s.onsite.flows, tc), specificDischarge,
  }) : null)
  const gravelOf = (s: Storm, facility: GravelInput) => (p.gravel && s.gravel ? calcGravel({
    input: facility, areaHa: p.gravel.areaHa, runoff: p.gravel.runoff,
    rain: s.rain, tc, inflow: hydrograph(s.gravel.flows, tc), specificDischarge,
  }) : null)
  const onsiteDesign = onsiteOf(storms[0], input.onsite)
  const gravelDesign = gravelOf(storms[0], input.gravel)
  // 流出抑制施設のオリフィスは計画降雨で決め、短い確率年でも同じ寸法とする
  const facilities = storms.map((s, i) => (i === 0 ? { onsite: onsiteDesign, gravel: gravelDesign } : {
    onsite: onsiteOf(s, { ...input.onsite, orificeM: onsiteDesign?.orifice.widthM ?? 0 }),
    gravel: gravelOf(s, { ...input.gravel, orificeM: gravelDesign?.orifice?.widthM ?? 0 }),
  }))
  // 確率年ごとの調整池への流入量。効果の比較のため、施設ごとに見込まない場合も計算する
  const pondInflows = (useOnsite: boolean, useGravel: boolean) => storms.map((s, i) => {
    const { onsite, gravel } = facilities[i]
    let q = hydro(s.direct.flows)
    if (s.onsite && onsite) q = add(q, useOnsite ? onsite.routing.outflow : hydrograph(s.onsite.flows, tc))
    if (s.gravel && gravel) q = add(q, useGravel ? gravel.routing.outflow : hydrograph(s.gravel.flows, tc))
    return q
  })

  // 調整池の貯留追跡。どの確率年でも最大流入量が許容放流量以下なら調節は不要
  let guessMm = orificeGuessMm(Math.min(...periods.map((x) => x.allowableM3s)), count)
  const solve = (inflows: number[][]) => {
    const peaks = inflows.map((q) => Math.max(...q))
    const over = periods.map((_, i) => i).filter((i) => peaks[i] > periods[i].allowableM3s)
    if (over.length === 0) {
      return { peaks, orifices: [], autoSized: false, upperAuto: null, notes: [], routings: inflows.map((q, i) => passThrough(storms[i].rain, tc, q)) }
    }
    const route = (i: number, orifices: PondOrifice[], untilPeak = false) => {
      const discharge = dischargeFn(orifices)
      return routeStorage({ rain: storms[i].rain, tc, inflow: inflows[i], volumeAt, orifice: (h) => discharge(sedimentDepthM + h), untilPeak })
    }
    const autoSize = (cases: number[], uppers: PondOrifice[]) => sizeLowestOrifice({
      cases: cases.length, guessMm, hasUpper: uppers.length > 0,
      ratioOf: (k, m, withUpper) =>
        route(cases[k], [lowest(m, m), ...(withUpper ? uppers : [])], true).maxOutflowM3s / periods[cases[k]].allowableM3s,
    })
    let uppers = upper.orifices, upperAuto: ExactResult['upperAuto'] = null
    const notes: string[] = []
    if (autoUpper) {
      // 下段は、下流の流過能力まで調節する確率年（periods の2番目）だけで決め、上段はその最高水位より上に置く（第10条の解説(5)(6)）
      uppers = []
      const low = p.periods.length > 1 && over.includes(1) ? 1 : null
      const lowSize = low === null || manual ? 0 : autoSize([low], [])
      if (low === null) {
        notes.push('下段のオリフィスだけで条件を満たすため、2段目は計上していません。')
      } else if (manual || lowSize > 0) {
        const lower = manual ? lowest(widthM, heightM) : lowest(lowSize, lowSize)
        const lowLevelM = sedimentDepthM + route(low, [lower]).maxDepthM
        const sillM = autoUpper.sill ? Math.ceil(lowLevelM * 100 - 1e-6) / 100 : autoUpper.input.sillM
        const stagesWith = (m: number) => resolveUpperOrifices(input.upperOrifices.map((u, i) => (i > 0 ? u
          : { ...u, sillM, ...(autoUpper.size ? { widthM: m, heightM: m, diameterM: m } : {}) })), sedimentDepthM, ORIFICE_COEFF_DEFAULT).orifices
        const m = autoUpper.size ? sizeUpperOrifice(over.length, (k, x) =>
          route(over[k], [lower, ...stagesWith(x)], true).maxOutflowM3s / periods[over[k]].allowableM3s) : 1
        if (m > 0) {
          uppers = stagesWith(m)
          upperAuto = { sill: autoUpper.sill, size: autoUpper.size }
          return { peaks, orifices: [lower, ...uppers], autoSized: !manual, upperAuto, notes, routings: inflows.map((_, i) => route(i, [lower, ...uppers])) }
        }
        notes.push(sillM < lowLevelM - 0.005
          ? `2段目の敷高（${sillM.toFixed(2)} m）が、1/${periods[low].returnPeriodYears} 年確率の最高水位（${lowLevelM.toFixed(2)} m）より低く、使える寸法がないため、1段のオリフィスで計算しています。敷高を空欄にすると自動で決まります。`
          : '2段目に使える寸法（5 cm 以上）がないため、1段のオリフィスで計算しています。')
      }
    }
    const size = manual ? null : autoSize(over, uppers)
    if (size) guessMm = size * 1000              // 施設を見込まない場合の計算は、近い寸法から始める
    const orifices = [size === null ? lowest(widthM, heightM) : lowest(size, size), ...uppers]
    return { peaks, orifices, autoSized: !manual, upperAuto, notes, routings: inflows.map((_, i) => route(i, orifices)) }
  }

  const { rain, direct, onsite: onsiteRunoff, gravel: gravelRunoff } = storms[0]
  const flows = [onsiteRunoff, gravelRunoff].reduce((s, z) => (z ? add(s, z.flows) : s), direct.flows)
  const pond = solve(pondInflows(true, true))
  const results = periods.map((x, i): PeriodResult => ({
    ...x, rain: storms[i].rain, peakInflowM3s: pond.peaks[i], routing: pond.routings[i],
    highWaterDepthM: sedimentDepthM + pond.routings[i].maxDepthM,
    ok: pond.routings[i].maxOutflowM3s <= x.allowableM3s + 1e-9,
  }))
  const { highWaterDepthM } = results[0]
  const orificeWarnings = pond.orifices.length === 0 ? [] : [
    ...(autoUpper ? upper.warnings.filter((w) => !w.startsWith('オリフィス2段目')) : upper.warnings), ...pond.notes,
    ...(p.article10 && results.length > 1 ? pond.orifices.filter((o) => o.stage > 1 && o.sillM < results[1].highWaterDepthM - 0.005).map((o) =>
      `オリフィス${o.stage}段目の敷高（${o.sillM.toFixed(2)} m）が、1/${results[1].returnPeriodYears} 年確率の最高水位（${results[1].highWaterDepthM.toFixed(2)} m）より低くなっています。技術基準第10条の解説は、この洪水を下段だけで調節し、上段をその水位以上に置くとしています。`) : []),
    ...pond.orifices.filter((o) => Math.min(o.widthM, o.heightM) < MIN_ORIFICE_M - 1e-9).map((o) =>
      `オリフィス${pond.orifices.length > 1 ? `${o.stage}段目` : ''}が標準の最小寸法（5 cm、${p.article10 ? '千葉県の手引を参考' : '手引の解説 6-3 を準用'}）より小さくなっています。閉塞しやすいため、寸法や段数を見直してください。`),
    ...pond.orifices.filter((o) => o.stage > 1 && highWaterDepthM <= o.sillM).map((o) =>
      `オリフィス${o.stage}段目の敷高（${o.sillM.toFixed(2)} m）が最高水位（${highWaterDepthM.toFixed(2)} m）以上のため、計画降雨では放流しません。`),
  ]

  const zones = [
    { onsite: false, design: p.direct.infiltration, flows: direct.split },
    { onsite: true, design: p.onsite?.infiltration ?? null, flows: onsiteRunoff?.split ?? null },
  ].filter((z): z is InfiltrationZone => z.design !== null && z.flows !== null)

  const withoutOnsite = onsiteDesign ? solve(pondInflows(false, true)) : pond
  const withoutGravel = gravelDesign ? solve(pondInflows(true, false)) : pond
  const infiltrationOnly = !gravelDesign ? withoutOnsite : !onsiteDesign ? withoutGravel : solve(pondInflows(false, false))
  return {
    concentrationTimeMin: tc, rain, flows, directFlows: direct.flows, orificeWarnings,
    peakInflowM3s: pond.peaks[0], orifices: pond.orifices, autoSized: pond.autoSized, routing: pond.routings[0],
    sedimentDepthM, highWaterDepthM, periods: results.slice(0, p.periods.length), middle: results.slice(p.periods.length),
    governing: results.reduce((m, x) => (storageOf(x.routing) > storageOf(m.routing) ? x : m)),
    upperAuto: pond.upperAuto, durationHours: p.durationHours,
    infiltration: zones.length > 0 ? {
      zones,
      floodStorageWithoutM3: maxStorageOf(solve(storms.map((s) => hydro(s.rain.map((r) => calcPeakFlow(runoff, r, areaHa))))).routings),
      floodStorageWithM3: maxStorageOf(infiltrationOnly.routings),
    } : null,
    onsite: onsiteDesign ? {
      design: onsiteDesign,
      peakInflowWithoutM3s: withoutOnsite.peaks[0],
      floodStorageWithoutM3: maxStorageOf(withoutOnsite.routings),
    } : null,
    gravel: gravelDesign && gravelRunoff ? {
      design: gravelDesign, flows: gravelRunoff.flows,
      peakInflowWithoutM3s: withoutGravel.peaks[0],
      floodStorageWithoutM3: maxStorageOf(withoutGravel.routings),
    } : null,
  }
}

// 流域を、調整池へ直接流入する区域と、オンサイト貯留施設・砕石空隙貯留浸透施設を経由する区域に分け、それぞれの浸透施設の効果を求める
function calcZones(input: GeneralInput, standard: GeneralStandard, areas: number[], runoffFactor: number): {
  direct: Zone; onsite: Zone | null; gravel: Zone | null; error: string | null; warnings: string[]
} {
  const { surfaces } = standard
  const warnings: string[] = []
  const zone = (zoneAreas: number[], infiltration: InfiltrationResult | null): Zone => {
    const areaHa = zoneAreas.reduce((s, a) => s + a, 0)
    const sum = surfaces.reduce((s, c, i) => s + c.runoff * zoneAreas[i], 0)
    return { areaHa, runoff: areaHa > 1e-9 ? (sum / areaHa) * runoffFactor : 0, infiltration }
  }
  const fail = (error: string) => ({ direct: zone(areas, null), onsite: null, gravel: null, error, warnings })

  const missing = input.onsite.enabled ? onsiteMissing(input.onsite) : []
  if (missing.length > 0) warnings.push(`${missing.join('、')}が未入力のため、オンサイト貯留施設の効果を見込んでいません。`)
  const useOnsite = input.onsite.enabled && missing.length === 0
  const catchment = surfaces.map((s) => (useOnsite ? input.onsite.catchment[s.key] ?? 0 : 0))
  const over = surfaces.find((_, i) => catchment[i] > areas[i] + 1e-9)
  if (over) return fail(`オンサイト貯留施設の集水面積（${over.label}）が${over.label}の面積を超えています。`)

  const gravelLack = input.gravel.enabled ? gravelMissing(input.gravel) : []
  if (gravelLack.length > 0) warnings.push(`砕石空隙貯留の${gravelLack.join('、')}が未入力のため、砕石空隙貯留浸透施設の効果を見込んでいません。`)
  const useGravel = input.gravel.enabled && gravelLack.length === 0
  const gravelAreas = surfaces.map((s) => (useGravel ? input.gravel.catchment[s.key] ?? 0 : 0))
  const gravelOver = surfaces.find((_, i) => catchment[i] + gravelAreas[i] > areas[i] + 1e-9)
  if (gravelOver) {
    return fail(`${useOnsite ? 'オンサイト貯留施設と' : ''}砕石空隙貯留浸透施設の集水面積（${gravelOver.label}）${useOnsite ? 'の合計' : ''}が${gravelOver.label}の面積を超えています。`)
  }
  const directAreas = areas.map((a, i) => Math.max(0, a - catchment[i] - gravelAreas[i]))

  const { facilities } = input.infiltration
  const treatedHa = (t: Record<string, number>) => surfaces.reduce((s, c) => s + (t[c.key] ?? 0), 0)
  const onsitePart = { ...input.infiltration, treated: input.onsite.infiltrated, facilities: facilities.filter((f) => f.onsite) }
  const directPart = { ...input.infiltration, facilities: facilities.filter((f) => !f.onsite) }
  const isUsed = (part: InfiltrationInput) => treatedHa(part.treated) > 0 || part.facilities.some((f) => f.quantity > 0)
  const none = { result: null, error: null, warnings: [] as string[] }

  const onsiteInf = useOnsite && isUsed(onsitePart)
    ? calcInfiltration(onsitePart, surfaces, catchment, runoffFactor, 'オンサイト貯留施設の集水区域の') : none
  // 施設をすべてオンサイト側に置いたときは、調整池側の未入力を警告しない
  const directInf = isUsed(directPart) || !(useOnsite && isUsed(onsitePart))
    ? calcInfiltration(directPart, surfaces, directAreas, runoffFactor, useOnsite || useGravel ? '調整池へ直接流入する区域の' : '') : none
  const error = directInf.error ?? onsiteInf.error
  if (error) return fail(error)
  if (input.infiltration.enabled && !useOnsite && onsitePart.facilities.some((f) => f.quantity > 0)) {
    warnings.push('流入先をオンサイト貯留施設とした浸透施設は、効果を見込んでいません。')
  }
  return {
    direct: zone(directAreas, directInf.result),
    onsite: useOnsite ? zone(catchment, onsiteInf.result) : null,
    gravel: useGravel ? zone(gravelAreas, null) : null,
    error: null,
    warnings: [...new Set([...warnings, ...directInf.warnings, ...onsiteInf.warnings])],
  }
}

export function calcGeneral(p: {
  input: GeneralInput; standard: GeneralStandard
  rainfall: Record<number, RainfallCoefficients> | undefined
  detailedRainfall?: Record<number, RainfallCoefficients>   // 第10条で使う、間の確率年を含む式
  returnPeriod: number; allowableDischargeM3s: number; concentrationTimeMin: number
  structure: StructureInput
}): { result: GeneralResult | null; errors: string[] } {
  const { standard } = p
  const useArticle10 = !standard.exactMethod && standard.article10 !== null && p.input.article10
  // 第10条では流出抑制施設を見込まない（県の資料は別の基準によるとしている）
  const input = useArticle10 ? {
    ...p.input, infiltration: { ...p.input.infiltration, enabled: false }, onsite: { ...p.input.onsite, enabled: false },
    gravel: { ...p.input.gravel, enabled: false },
  } : p.input
  const coeff = p.rainfall?.[p.returnPeriod]
  if (!p.rainfall || !coeff) return { result: null, errors: ['降雨強度式の地域または確率年が選択されていません。'] }

  if (!validConcentrationTime(p.concentrationTimeMin)) return { result: null, errors: [`②水文計算の到達時間: ${CONCENTRATION_TIME_ERROR}`] }

  const areas = standard.surfaces.map((s) => input.areas[s.key] ?? 0)
  const area = areas[0] + areas[1]
  if (area <= 0) return { result: null, errors: ['流域の面積を入力してください。'] }
  if (input.pondType !== 'excavated' && input.spillwayWidthM <= 0) {
    return { result: null, errors: ['余水吐の越流幅を入力してください。'] }
  }

  const useExact = useArticle10 || (standard.exactMethod && input.storageMethod === 'exact')
  if (useArticle10) {
    if (p.allowableDischargeM3s <= 0) return { result: null, errors: ['第10条の計算では下流の流過能力が必要です。基本条件に入力してください。'] }
    if (!validConcentrationTime(input.preConcentrationTimeMin)) {
      return { result: null, errors: [`開発前の到達時間: ${CONCENTRATION_TIME_ERROR}`] }
    }
    if (!p.detailedRainfall) return { result: null, errors: ['第10条の計算に使う降雨強度式がありません。'] }
  }
  if (useExact && p.allowableDischargeM3s <= 0) {
    return { result: null, errors: ['厳密計算法では許容放流量が必要です。許容放流量を入力してください。'] }
  }
  const shapeErrors = poolErrors(p.structure)
  if (useExact && shapeErrors.length > 0) {
    return { result: null, errors: shapeErrors.map((e) => `③構造設計の池の形状: ${e}`) }
  }
  if (useExact && p.structure.shape !== 'irregular' && (p.structure.bottomWidthM <= 0 || p.structure.poolLengthM <= 0)) {
    return { result: null, errors: ['厳密計算法では池の寸法が必要です。③構造設計で池底幅と池長を入力してください。'] }
  }

  const article10 = useArticle10 && p.detailedRainfall && standard.article10 ? planArticle10({
    rainfall: p.detailedRainfall, planYears: p.returnPeriod, capacityM3s: p.allowableDischargeM3s, areaHa: area,
    preRunoff: standard.article10.preRunoff, preTimeMin: input.preConcentrationTimeMin,
  }) : null

  const plan1Standard = input.storageMethod === 'plan1' ? standard.plan1 : null
  const plan1Area = plan1Standard?.areas.find((a) => a.id === input.plan1Area)
  if (plan1Standard && !plan1Area) {
    return { result: null, errors: ['雨水排水計画その1の区域（1ha当たりの必要洪水調節容量）を選択してください。'] }
  }
  if (plan1Standard && shapeErrors.length > 0) {
    return { result: null, errors: shapeErrors.map((e) => `③構造設計の池の形状: ${e}`) }
  }
  if (plan1Standard && p.structure.shape !== 'irregular' && (p.structure.bottomWidthM <= 0 || p.structure.poolLengthM <= 0)) {
    return { result: null, errors: ['オリフィスの計算には池の寸法が必要です。③構造設計で池底幅と池長を入力してください。'] }
  }

  // 面積による加重平均
  const runoffRaw = standard.surfaces.reduce((s, c, i) => s + c.runoff * areas[i], 0) / area
  const runoff = input.capRunoff && standard.runoffCap !== null ? Math.min(runoffRaw, standard.runoffCap) : runoffRaw

  const zones = useExact ? calcZones(input, standard, areas, runoff / runoffRaw) : null
  if (zones?.error) return { result: null, errors: [zones.error] }

  const allowableM3s = plan1Standard ? plan1Standard.dischargeRate * area : article10?.planAllowableM3s ?? p.allowableDischargeM3s
  const simplified = calcRequiredStorage({
    basinAreaHa: area, runoffCoefficient: runoff, allowableDischargeM3s: allowableM3s,
    concentrationTimeMin: p.concentrationTimeMin, rainfall: coeff,
  })

  const autoId = standard.autoSediment(areas[0])
  const sediment = standard.sediment.find((s) => s.id === (input.sedimentOption || autoId)) ?? standard.sediment[0]
  const years = sediment.perYear ? input.sedimentYears || sediment.standardYears : 1
  const sedimentArea = input.sedimentAreaHa || (standard.sedimentArea === 'first' ? areas[0] : area)
  const sedimentM3 = Math.ceil(sedimentArea * sediment.rate * years - 1e-6)

  const low = article10?.years.find((y) => y.returnPeriodYears === article10.lowYears)
  const extra = article10
    ? { periods: low ? [{ returnPeriodYears: low.returnPeriodYears, coeff: low.coeff, allowableM3s: article10.capacityM3s }] : [], warnings: [] }
    : resolvePeriods(input.extraPeriods, p.rainfall, p.returnPeriod)
  const exact = zones ? calcExactCached({
    input, structure: p.structure, runoff, areaHa: area, tc: p.concentrationTimeMin, sedimentM3,
    periods: [{ returnPeriodYears: p.returnPeriod, allowableM3s, coeff }, ...extra.periods],
    middle: [...(article10?.middle ?? [])].reverse().map((y) => ({ returnPeriodYears: y.returnPeriodYears, coeff: y.coeff, allowableM3s: y.peakM3s })),
    article10: article10 !== null, durationHours: article10?.durationHours ?? 24,
    direct: zones.direct, onsite: zones.onsite, gravel: zones.gravel,
  }) : null
  const circle = input.orificeShape === 'circle'
  const plan1 = plan1Standard && plan1Area ? calcPlan1({
    standard: plan1Standard, area: plan1Area, basinAreaHa: area, sedimentM3, structure: p.structure,
    orifice: {
      shape: input.orificeShape, widthM: circle ? input.orificeDiameterM : input.orificeWidthM,
      heightM: circle ? input.orificeDiameterM : input.orificeHeightM,
      count: Math.max(1, Math.round(input.orificeCount)), coeff: input.orificeCoeff || ORIFICE_COEFF_DEFAULT,
    },
  }) : null
  const flood = exact || plan1 ? {
    ...simplified,
    requiredStorageM3: exact ? storageOf(exact.governing.routing) : plan1!.floodStorageM3,
    criticalDurationMin: exact ? Math.round(exact.routing.maxTimeMin) : 0,
    rainfallIntensityMmhr: calcRainfallIntensity(p.concentrationTimeMin, coeff),
  } : simplified

  const rainfall = p.rainfall
  const spillwayFor = (scale: { returnPeriod: number; factor: number }) => calcSpillway({
    ...scale, rainfall, concentrationTimeMin: p.concentrationTimeMin, runoff, areaHa: area,
    widthM: input.spillwayWidthM, coeff: standard.spillwayCoeff,
  })
  const dam = input.pondType !== 'excavated'
  const base = dam ? spillwayFor({ returnPeriod: standard.spillwayReturnPeriod(areas[0]), factor: SPILLWAY_FACTOR }) : null
  const alternative = dam ? standard.spillwayAlternative?.(areas[0]) : null
  const spillwayCases: SpillwayCase[] = base && alternative ? [
    { ...base, source: alternative.baseSource },
    { ...spillwayFor({ returnPeriod: alternative.returnPeriod, factor: alternative.factor }), source: alternative.source },
  ] : []
  const spillway = spillwayCases.length > 0 ? largerSpillway(spillwayCases) : base

  const warnings: string[] = []
  if (!plan1 && p.returnPeriod < standard.standardReturnPeriod) {
    warnings.push(`確率年 1/${p.returnPeriod} 年は県の標準（1/${standard.standardReturnPeriod} 年）より短い設定です。${standard.returnPeriodNote}`)
  }
  if (sediment.id !== autoId && standard.sedimentArea === 'first') {
    warnings.push('堆砂量の区分が開発面積と一致していません。')
  }
  if (sedimentArea > area + 0.0005) warnings.push('堆砂量の対象面積が流域面積を超えています。')
  if (flood.requiredStorageM3 > 0) {
    if (!exact && !plan1 && flood.criticalDurationMin >= MAX_DURATION_MIN) {
      warnings.push(standard.exactMethod ? UNCONVERGED_WARNING
        : UNCONVERGED_WARNING.replace('厳密計算法で確認してください。', '継続時間を24時間より長くした計算で、別に確認してください。'))
    }
    if (allowableM3s / area < 0.02 && !standard.advice) {      // advice に県の同じ目安がある
      warnings.push('許容放流比流量が 0.02 m³/s/ha 未満です。排水に長時間を要するため、容量の割増しを管理者と協議してください。')
    }
  }
  if (plan1) {
    warnings.push(plan1Standard!.note)
    const facilities = [input.infiltration.enabled && '浸透施設', input.onsite.enabled && 'オンサイト貯留施設', input.gravel.enabled && '砕石空隙貯留浸透施設'].filter(Boolean)
    if (facilities.length > 0) {
      warnings.push(`その1は調整池だけを計画する場合の方法で、${facilities.join('・')}を計画する場合には適用できません（手引 第2条の解説）。厳密計算法を選択してください。`)
    }
    if (input.extraPeriods.length > 0) warnings.push('その1では確率年ごとの許容放流量を判定しません。')
    if (input.upperOrifices.length > 0) warnings.push('その1ではオリフィスの2段目以上を見込みません。')
    warnings.push(...plan1.warnings)
  } else if (standard.exactMethod && !exact) {
    warnings.push('手引の標準は厳密計算法（後方集中型・24時間）です。簡便式の適用の可否を河川管理者と事前に協議してください。')
    if (input.infiltration.enabled) warnings.push('簡便式では浸透施設の効果を見込みません。')
    if (input.onsite.enabled) warnings.push('簡便式ではオンサイト貯留施設の効果を見込みません。')
    if (input.extraPeriods.length > 0) warnings.push('簡便式では確率年ごとの許容放流量を判定しません。')
    if (input.gravel.enabled) warnings.push('簡便式では砕石空隙貯留浸透施設の効果を見込みません。')
  }
  if (exact) {
    warnings.push(...(zones?.warnings ?? []), ...(exact.onsite?.design.warnings ?? []), ...(exact.gravel?.design.warnings ?? []))
    if (!article10 && p.concentrationTimeMin < 10) warnings.push('洪水到達時間が 10 分未満です。手引の解説では 10 分を最小値としています。')
    const { governing } = exact
    if (governing.returnPeriodYears !== p.returnPeriod) {
      warnings.push(`1/${governing.returnPeriodYears} 年確率の貯留量 ${storageOf(governing.routing).toLocaleString()} m³ が、計画確率年（1/${p.returnPeriod} 年）の ${storageOf(exact.routing).toLocaleString()} m³ より大きいため、必要貯留量と最高水位は 1/${governing.returnPeriodYears} 年確率の値で決めています。降雨強度式と許容放流量を確認してください。`)
    }
    if (governing.highWaterDepthM > p.structure.waterDepthM + 0.005) {
      warnings.push(`最高水位（池底から ${governing.highWaterDepthM.toFixed(2)} m）が設計水深 ${p.structure.waterDepthM.toFixed(2)} m を超えています。③構造設計で池の寸法を見直してください。必要貯留量は池の寸法に応じて再計算されます。`)
    }
    warnings.push(...extra.warnings, ...exact.orificeWarnings)
    if (exact.orifices.length > 0 && exact.routing.maxOutflowM3s > allowableM3s + 1e-9) {
      warnings.push('最大放流量が許容放流量を超えています。④放流設備でオリフィスの寸法を見直してください。')
    }
    warnings.push(...exact.periods.slice(1).filter((x) => !x.ok).map((x) =>
      `1/${x.returnPeriodYears} 年確率の最大放流量 ${x.routing.maxOutflowM3s.toFixed(3)} m³/s が、許容放流量 ${x.allowableM3s.toFixed(3)} m³/s を超えています。④放流設備でオリフィスの寸法や段の敷高を見直してください。`))
    const over = [...exact.middle].reverse().filter((x) => !x.ok)
    if (over.length > 0) warnings.push(`間の確率年（${over.map((x) => `1/${x.returnPeriodYears}`).join('、')} 年）で、最大放流量が開発前のピーク流量を超えています（技術基準第10条の解説(6)）。④放流設備で上段のオリフィスを小さくするか、敷高を上げてください。`)
  }
  if (article10) {
    const f = (n: number) => n.toFixed(3)
    if (article10.lowYears === null) {
      warnings.push(article10.capacityM3s >= article10.planPeakM3s
        ? `下流の流過能力 ${f(article10.capacityM3s)} m³/s が、1/${p.returnPeriod} 年確率の開発前のピーク流量 ${f(article10.planPeakM3s)} m³/s 以上のため、開発前のピーク流量まで調節します。`
        : `下流の流過能力 ${f(article10.capacityM3s)} m³/s に相当する開発前の確率年が 1/${p.returnPeriod} 年に近いため、安全側として 1/${p.returnPeriod} 年確率まで流過能力以下に調節します（第10条(3)）。`)
    } else if (article10.lowYears > 3) {
      warnings.push(`下流の流過能力が 1/3 年確率の開発前のピーク流量より大きいため、第10条(3) により 1/${article10.lowYears} 年確率までを流過能力以下に調節します（式のある確率年のうち安全側のもの）。`)
    }
    if (input.preConcentrationTimeMin < p.concentrationTimeMin) warnings.push('開発前の到達時間が開発後より短くなっています。通常は開発前のほうが長くなります。')
    if (p.input.infiltration.enabled || p.input.onsite.enabled || p.input.gravel.enabled) warnings.push('第10条の計算では、浸透施設や貯留施設の効果を見込みません。')
  }
  if (spillway && spillwayCases.length > 0) {
    const list = spillwayCases.map((c) => `${c.source}（1/${c.returnPeriod} 年 × ${c.factor}）では ${c.dischargeM3s.toFixed(3)} m³/s、越流水深 ${c.headM.toFixed(2)} m`).join('、')
    warnings.push(`余水吐の規模は、県の資料により異なる。${list}となる。本計算では、大きいほうの 1/${spillway.returnPeriod} 年 × ${spillway.factor} で設計し、判定した。どちらによるかは県に確認すること。`)
  }
  warnings.push(...(standard.advice?.({ developedHa: areas[0], areaHa: area, allowableM3s: p.allowableDischargeM3s, pondType: input.pondType, article10: article10 !== null }) ?? []))

  return {
    errors: [],
    result: {
      basinAreaHa: area, runoffRaw, runoff, peakFlowM3s: flood.peakFlowM3s,
      floodStorageM3: flood.requiredStorageM3, criticalDurationMin: flood.criticalDurationMin,
      criticalIntensityMmhr: flood.rainfallIntensityMmhr,
      sediment, sedimentYears: years, sedimentAreaHa: sedimentArea, sedimentM3,
      requiredStorageM3: flood.requiredStorageM3 + sedimentM3,
      spillway,
      spillwayCases,
      exact,
      article10,
      plan1,
      concentrationTimeMin: p.concentrationTimeMin,
      condition: exact || plan1 ? null : releaseCondition(
        { areaHa: area, runoffDesign: runoff, concentrationTimeMin: p.concentrationTimeMin },
        { returnPeriodYears: p.returnPeriod, coeff, allowableM3s: p.allowableDischargeM3s, basis: '' }),
      requiredFreeboardM: spillway ? spillway.headM + standard.freeboardDamM : FREEBOARD_EXCAVATED_M,
      warnings,
    },
  }
}

// 簡便式の池について、最高水位と放流量を判定する
export function checkGeneralRelease(
  base: DischargeCalcResult, r: GeneralResult, structure: StructureInput, discharge: DischargeInput,
): DischargeCalcResult {
  return withReleaseCheck(base, r.condition && checkRelease({
    conditions: [r.condition], sedimentM3: r.sedimentM3, structure, discharge,
    basin: { areaHa: r.basinAreaHa, runoffDesign: r.runoff, concentrationTimeMin: r.concentrationTimeMin },
  }))
}

const EPS = 1e-9

// 土質ごとの勾配。土質が未選択なら、すべての土質で満たす値かどうかだけを判定する
function checkFillSlope(standard: GeneralStandard, materials: FillMaterial[], materialId: string, slopeRatio: number): StandardCheck {
  const material = materials.find((m) => m.id === materialId)
  const note = standard.slopeNote.fill
  if (material) {
    const downstream = `下流側は 1:${material.downstream} 以上（別途確認）`
    return {
      status: slopeRatio >= material.upstream - EPS ? 'ok' : 'ng', required: `上流側 1:${material.upstream} 以上`,
      note: `技術基準 表-3-4 ${material.label}。${downstream}。${note}`,
    }
  }
  const all = materials.map((m) => m.upstream), low = Math.min(...all), high = Math.max(...all)
  return {
    status: slopeRatio < low - EPS ? 'ng' : slopeRatio >= high - EPS ? 'ok' : 'unconfirmed',
    required: `上流側 土質により 1:${low}～${high} 以上`,
    note: `技術基準 表-3-4。①基本条件で堤体の土質を選ぶと判定する。${note}`,
  }
}

// 余裕高・のり面勾配を基準と比較する。県の規定を確認できていない項目は OK とせず「未確認」、数値の規定がない項目は「規定なし」とする
export function checkGeneral(
  standard: GeneralStandard, pondType: DamType, structure: StructureInput, requiredFreeboardM: number,
  p: { fillMaterial?: string; spillwayCases?: SpillwayCase[] } = {},
): GeneralChecks {
  const enough = structure.freeboardM >= requiredFreeboardM - EPS
  const required = `${requiredFreeboardM.toFixed(2)} m 以上`
  const freeboardRule = standard.freeboardRule[pondType]
  const freeboardNote = standard.freeboardNote[pondType]
  const actual = `余裕高 ${structure.freeboardM.toFixed(2)} m`
  const cases = p.spillwayCases ?? []
  const caseNote = cases.length === 0 ? '' : `。${cases.map((c) => `${c.source}の規模（1/${c.returnPeriod} 年 × ${c.factor}）では ${(c.headM + standard.freeboardDamM).toFixed(2)} m 以上`).join('、')}。大きいほうで判定`
  let freeboard: StandardCheck
  if (freeboardRule !== 'confirmed') {
    freeboard = {
      status: freeboardRule === 'none' ? 'none' : 'unconfirmed', required: `参考 ${required}`,
      note: `${freeboardNote}に照らすと${enough ? '満足' : '不足'}（${actual}）`,
    }
  } else {
    freeboard = { status: enough ? 'ok' : 'ng', required, note: `${freeboardNote ? `${freeboardNote}。` : ''}${actual}${caseNote}` }
  }

  const rule = standard.slope[pondType]
  const slopeNote = standard.slopeNote[pondType]
  let slope: StandardCheck
  if (structure.shape === 'rectangular' || (structure.shape === 'irregular' && structure.slopeRatio <= 0)) {
    slope = { status: 'unconfirmed', required: '－', note: '直壁のため勾配の比較は対象外。壁体の構造計算が別途必要' }
  } else if (pondType === 'fill' && standard.fillMaterials) {
    slope = checkFillSlope(standard, standard.fillMaterials, p.fillMaterial ?? '', structure.slopeRatio)
  } else if (rule === 'none') {
    slope = { status: 'none', required: '－', note: slopeNote }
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
