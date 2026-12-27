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
  hydrograph, passThrough, rearConcentratedRain, routeStorage, type RoutingResult,
} from './routing'
import {
  calcInfiltration, defaultInfiltrationInput, infiltrationFlows,
  type InfiltrationInput, type InfiltrationResult, type ZoneFlows,
} from './infiltration'
import {
  MIN_ORIFICE_M, resolveUpperOrifices, sizeLowestOrifice, totalDischarge,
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
  storageMethod: StorageMethod    // 厳密計算法を標準とする県でのみ有効
  orificeShape: OrificeShape      // 1段目（最下段）。敷高は設計堆砂面
  orificeDiameterM: number        // 円形の内径。0 = 許容放流量から自動設定
  orificeWidthM: number           // 矩形の幅・高さのどちらかが 0 なら、許容放流量から正方形で自動設定
  orificeHeightM: number
  orificeCount: number
  orificeCoeff: number
  upperOrifices: UpperOrificeInput[] // 2段目以上
  infiltration: InfiltrationInput // 厳密計算法でのみ見込む
  onsite: OnsiteInput             // 同上
  gravel: GravelInput             // 同上（砕石空隙貯留浸透施設）
}

export type StorageMethod = 'exact' | 'simplified'

// 厳密計算法の計算結果
export interface ExactResult {
  concentrationTimeMin: number
  rain: number[]
  flows: number[]                 // 降雨時間ごとの流出量（浸透施設の効果を見込み、オンサイト貯留・砕石空隙貯留の前の値）
  orifices: PondOrifice[]         // 1段目から順。空 = 洪水調節が不要
  orificeWarnings: string[]
  autoSized: boolean              // 1段目の寸法を自動設定した
  routing: RoutingResult
  sedimentDepthM: number          // 池底から堆砂面（オリフィス敷高）まで
  highWaterDepthM: number         // 池底から最高水位まで
  peakInflowM3s: number           // 調整池への最大流入量（浸透施設とオンサイト貯留施設の効果を見込んだ値）
  infiltration: InfiltrationEffect | null
  onsite: OnsiteEffect | null
  gravel: GravelEffect | null
  directFlows: number[]           // 調整池へ直接流入する区域の流出量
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
  storageMethod: 'exact', orificeShape: 'rect', orificeDiameterM: 0, orificeWidthM: 0, orificeHeightM: 0,
  orificeCount: 1, orificeCoeff: ORIFICE_COEFF_DEFAULT, upperOrifices: [],
  infiltration: defaultInfiltrationInput(),
  onsite: defaultOnsiteInput(),
  gravel: defaultGravelInput(),
})

const storageOf = (r: RoutingResult) => Math.max(0, Math.ceil(r.maxVolumeM3 - 1e-6))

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

function calcExact(p: {
  input: GeneralInput; structure: StructureInput; coeff: RainfallCoefficients
  runoff: number; areaHa: number; tc: number; allowableM3s: number; sedimentM3: number
  direct: Zone                  // 調整池へ直接流入する区域
  onsite: Zone | null           // オンサイト貯留施設を経由する区域
  gravel: Zone | null           // 砕石空隙貯留浸透施設を経由する区域
}): ExactResult {
  const { input, structure, tc, runoff, areaHa } = p
  const rain = rearConcentratedRain(p.coeff, tc)
  const poolVolume = (waterDepthM: number) => calcPoolVolume({ ...structure, waterDepthM })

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
  const upper = resolveUpperOrifices(input.upperOrifices, sedimentDepthM, ORIFICE_COEFF_DEFAULT)
  const lowest = (w: number, h: number): PondOrifice =>
    ({ stage: 1, shape: input.orificeShape, widthM: w, heightM: h, count, coeff, sillM: sedimentDepthM })

  // 調整池の貯留追跡。最大流入量が許容放流量以下なら調節は不要
  const solve = (inflow: number[]) => {
    const peakInflowM3s = Math.max(...inflow)
    if (peakInflowM3s <= p.allowableM3s) {
      return { peakInflowM3s, orifices: [], autoSized: false, routing: passThrough(rain, tc, inflow) }
    }
    const route = (orifices: PondOrifice[], untilPeak = false) =>
      routeStorage({ rain, tc, inflow, volumeAt, orifice: (h) => totalDischarge(orifices, sedimentDepthM + h), untilPeak })
    const autoSize = () => sizeLowestOrifice({
      allowableM3s: p.allowableM3s, hasUpper: upper.orifices.length > 0,
      outflowOf: (m, withUpper) => route([lowest(m, m), ...(withUpper ? upper.orifices : [])], true).maxOutflowM3s,
    })
    const size = manual ? null : autoSize()
    const orifices = [size === null ? lowest(widthM, heightM) : lowest(size, size), ...upper.orifices]
    return { peakInflowM3s, orifices, autoSized: !manual, routing: route(orifices) }
  }

  const direct = zoneRunoff(rain, p.direct)
  const onsiteRunoff = p.onsite && zoneRunoff(rain, p.onsite)
  const gravelRunoff = p.gravel && zoneRunoff(rain, p.gravel)
  const flows = [onsiteRunoff, gravelRunoff].reduce((s, z) => (z ? add(s, z.flows) : s), direct.flows)
  const specificDischarge = p.allowableM3s / areaHa

  const onsiteDesign = p.onsite && onsiteRunoff ? calcOnsite({
    input: input.onsite, areaHa: p.onsite.areaHa, runoff: p.onsite.runoff,
    rain, tc, inflow: hydrograph(onsiteRunoff.flows, tc), specificDischarge,
  }) : null
  const gravelDesign = p.gravel && gravelRunoff ? calcGravel({
    input: input.gravel, areaHa: p.gravel.areaHa, runoff: p.gravel.runoff,
    rain, tc, inflow: hydrograph(gravelRunoff.flows, tc), specificDischarge,
  }) : null
  // 調整池への流入量。効果の比較のため、施設ごとに見込まない場合も計算する
  const pondInflow = (useOnsite: boolean, useGravel: boolean) => {
    let q = hydrograph(direct.flows, tc)
    if (onsiteRunoff && onsiteDesign) q = add(q, useOnsite ? onsiteDesign.routing.outflow : hydrograph(onsiteRunoff.flows, tc))
    if (gravelRunoff && gravelDesign) q = add(q, useGravel ? gravelDesign.routing.outflow : hydrograph(gravelRunoff.flows, tc))
    return q
  }
  const pond = solve(pondInflow(true, true))
  const highWaterDepthM = sedimentDepthM + pond.routing.maxDepthM
  const orificeWarnings = pond.orifices.length === 0 ? [] : [
    ...upper.warnings,
    ...pond.orifices.filter((o) => Math.min(o.widthM, o.heightM) < MIN_ORIFICE_M - 1e-9).map((o) =>
      `オリフィス${pond.orifices.length > 1 ? `${o.stage}段目` : ''}が標準の最小寸法（5 cm、手引の解説 6-3 を準用）より小さくなっています。閉塞しやすいため、寸法や段数を見直してください。`),
    ...pond.orifices.filter((o) => o.stage > 1 && highWaterDepthM <= o.sillM).map((o) =>
      `オリフィス${o.stage}段目の敷高（${o.sillM.toFixed(2)} m）が最高水位（${highWaterDepthM.toFixed(2)} m）以上のため、計画降雨では放流しません。`),
  ]

  const zones = [
    { onsite: false, design: p.direct.infiltration, flows: direct.split },
    { onsite: true, design: p.onsite?.infiltration ?? null, flows: onsiteRunoff?.split ?? null },
  ].filter((z): z is InfiltrationZone => z.design !== null && z.flows !== null)

  const withoutOnsite = onsiteDesign ? solve(pondInflow(false, true)) : pond
  const withoutGravel = gravelDesign ? solve(pondInflow(true, false)) : pond
  const infiltrationOnly = !gravelDesign ? withoutOnsite : !onsiteDesign ? withoutGravel : solve(pondInflow(false, false))
  return {
    concentrationTimeMin: tc, rain, flows, directFlows: direct.flows, ...pond, orificeWarnings,
    sedimentDepthM, highWaterDepthM,
    infiltration: zones.length > 0 ? {
      zones,
      floodStorageWithoutM3: storageOf(solve(hydrograph(rain.map((r) => calcPeakFlow(runoff, r, areaHa)), tc)).routing),
      floodStorageWithM3: storageOf(infiltrationOnly.routing),
    } : null,
    onsite: onsiteDesign ? {
      design: onsiteDesign,
      peakInflowWithoutM3s: withoutOnsite.peakInflowM3s,
      floodStorageWithoutM3: storageOf(withoutOnsite.routing),
    } : null,
    gravel: gravelDesign && gravelRunoff ? {
      design: gravelDesign, flows: gravelRunoff.flows,
      peakInflowWithoutM3s: withoutGravel.peakInflowM3s,
      floodStorageWithoutM3: storageOf(withoutGravel.routing),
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

  const zones = useExact ? calcZones(input, standard, areas, runoff / runoffRaw) : null
  if (zones?.error) return { result: null, errors: [zones.error] }

  const simplified = calcRequiredStorage({
    basinAreaHa: area, runoffCoefficient: runoff, allowableDischargeM3s: p.allowableDischargeM3s,
    concentrationTimeMin: p.concentrationTimeMin, rainfall: coeff,
  })

  const autoId = standard.autoSediment(areas[0])
  const sediment = standard.sediment.find((s) => s.id === (input.sedimentOption || autoId)) ?? standard.sediment[0]
  const years = sediment.perYear ? input.sedimentYears || sediment.standardYears : 1
  const sedimentArea = input.sedimentAreaHa || (standard.sedimentArea === 'first' ? areas[0] : area)
  const sedimentM3 = Math.ceil(sedimentArea * sediment.rate * years - 1e-6)

  const exact = zones ? calcExact({
    input, structure: p.structure, coeff, runoff, areaHa: area, tc: p.concentrationTimeMin,
    allowableM3s: p.allowableDischargeM3s, sedimentM3, direct: zones.direct, onsite: zones.onsite, gravel: zones.gravel,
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
    if (input.onsite.enabled) warnings.push('簡便式ではオンサイト貯留施設の効果を見込みません。')
    if (input.gravel.enabled) warnings.push('簡便式では砕石空隙貯留浸透施設の効果を見込みません。')
  }
  if (exact) {
    warnings.push(...(zones?.warnings ?? []), ...(exact.onsite?.design.warnings ?? []), ...(exact.gravel?.design.warnings ?? []))
    if (p.concentrationTimeMin < 10) warnings.push('洪水到達時間が 10 分未満です。手引の解説では 10 分を最小値としています。')
    if (exact.highWaterDepthM > p.structure.waterDepthM + 0.005) {
      warnings.push(`最高水位（池底から ${exact.highWaterDepthM.toFixed(2)} m）が設計水深 ${p.structure.waterDepthM.toFixed(2)} m を超えています。③構造設計で池の寸法を見直してください。必要貯留量は池の寸法に応じて再計算されます。`)
    }
    warnings.push(...exact.orificeWarnings)
    if (exact.orifices.length > 0 && exact.routing.maxOutflowM3s > p.allowableDischargeM3s + 1e-9) {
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
