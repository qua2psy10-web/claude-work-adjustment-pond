// 千葉県の雨水排水計画の様式（様式-1～8）に記入する値
// 出典: 千葉県「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」様式-1～8、「同 手引の解説」資料-5 記入例
//   雨水排水計画その1で計算した場合は様式-4、その2の場合は様式-5(1) を作成する

import type { AppState } from '../types'
import type { RainfallCoefficients } from '../standards/rainfall'
import { effectiveRegion } from '../standards/customRainfall'
import { GENERAL_STANDARDS } from '../standards/general'
import { calcPeakFlow, calcRainfallIntensity } from './hydrology'
import { isIrregular, parseElevation, stageRows } from './stages'
import { calcPoolArea, calcPoolVolume, depthForVolume } from './structure'
import { FACILITY_TYPES, type FacilityResult, type FacilityType } from './infiltration'
import { GRAVEL_SAFETY } from './gravel'
import type { GeneralDesign } from './general'
import type { OutletResult } from './outlet'

// --- 入力 ---

export interface LandUseRow { name: string; areaHa: number; imperviousHa: number }
export interface RiverSection {
  name: string; widthM: number; areaM2: number; perimeterM: number
  slopeInv: number            // 河床勾配 1/n の n
  roughness: number; basinKm2: number
}
export interface InfiltrationTest { facility: string; headM: number; specificM2: number; finalM3h: number }

export interface ChibaFormsInput {
  // 様式-1
  purpose: string; developer: string; periodFrom: string; periodTo: string
  company: string; department: string; designer: string; tel: string; email: string; address: string
  before: { forest: number; field: number; residential: number; other: number; public: number }
  landUse: LandUseRow[]
  river: string; riverManager: string; channel: string; channelManager: string
  overview: string
  // 集水面積・方針（様式-2、3、5）
  outsideHa: number           // 流域面積のうち地区外流入面積
  directHa: number            // 流域面積に含まない直接流出域
  directKind: '' | 'altered' | 'unaltered' | 'none'
  policy: 'plan2' | 'temporary'
  qcBasis: '' | 'capacity' | 'minimum'
  riverYears: number          // 放流先河川の計画規模（0 = 未入力）
  channelLengthM: number; velocityMs: number; inletMin: number
  sections: RiverSection[]
  // 様式-5
  pondName: string
  bedTp: string               // 標高は 0 や負の値があるため文字列で保持する
  foundationTp: string
  crestWidthM: number
  completedSediment: 'completed' | 'park'
  // 様式-6
  tests: InfiltrationTest[]
  directZone: string; gravelZone: string
  // 様式-7
  onsiteName: string; onsiteChannel: string; onsiteSource: string; onsitePlace: string
  onsiteType: '' | 'bank' | 'excavated' | 'underground'
  onsiteGroundTp: string
  // 様式-8
  managers: string; maintenance: string
}

export const MAX_LAND_USE = 10
export const MAX_SECTIONS = 8
export const MAX_TESTS = 3

export const newLandUse = (name = ''): LandUseRow => ({ name, areaHa: 0, imperviousHa: 0 })
export const newSection = (): RiverSection =>
  ({ name: '', widthM: 0, areaM2: 0, perimeterM: 0, slopeInv: 0, roughness: 0.03, basinKm2: 0 })
export const newTest = (): InfiltrationTest => ({ facility: '', headM: 0, specificM2: 0, finalM3h: 0 })

export const defaultChibaForms = (): ChibaFormsInput => ({
  purpose: '', developer: '', periodFrom: '', periodTo: '',
  company: '', department: '', designer: '', tel: '', email: '', address: '',
  before: { forest: 0, field: 0, residential: 0, other: 0, public: 0 },
  landUse: ['宅地', '道路', '公園', '調整池'].map(newLandUse),
  river: '', riverManager: '', channel: '', channelManager: '', overview: '',
  outsideHa: 0, directHa: 0, directKind: '', policy: 'plan2', qcBasis: '', riverYears: 0,
  channelLengthM: 0, velocityMs: 0, inletMin: 0, sections: [],
  pondName: '', bedTp: '', foundationTp: '', crestWidthM: 0, completedSediment: 'completed',
  tests: [], directZone: '', gravelZone: '',
  onsiteName: '', onsiteChannel: '', onsiteSource: '', onsitePlace: '', onsiteType: '', onsiteGroundTp: '',
  managers: '', maintenance: '',
})

export const ONSITE_TYPE_LABELS = { '': '', bank: '小堤', excavated: '小掘込', underground: '地下貯留' } as const

// --- 様式に記入する値（文字列。'' = 空欄、NA = 該当なし） ---

export const NA = '－'
const ONSITE_WEIR_COEFF = 1.8     // 手引の解説（6-3）式

export interface FacilityRow { label: string; unit: string; k0: string; kf: string; qf: string; c: string; alpha: string; q: string }
export type QuantityKey = FacilityType | 'gravel'
export interface ZoneRow {
  name: string; areaHa: number; treatedHa: number
  quantity: Partial<Record<QuantityKey, number>>
  design: Partial<Record<QuantityKey, number>>
  storageM3: number
}

export interface ChibaForms {
  form1: { developedHa: string; before: string[]; landUse: { name: string; area: string; ratio: string }[]; landUseTotal: string }
  form2: { q: string; qc: string; region: string; years: string; formula: string; qcAdopted: string; hasInfiltration: boolean; hasOnsite: boolean }
  plan1: { rate: string } | null        // 雨水排水計画その1（1ha当たりの必要洪水調節容量）
  form3: {
    sections: string[][]; minimum: string
    areaHa: string; rate: string; f: string
    table: string[][]; total: string[]
    tcFormula: string; tc: string; years: string; rainFormula: string; r: string; qFormula: string; flow: string; specific: string
  } | null
  form5: Record<
    | 'a1' | 'a2' | 'a' | 'direct' | 'directRate' | 'treated' | 'treatedRate' | 'meanInfiltration' | 'gravelStorage' | 'onsiteStorage'
    | 'years' | 'formula' | 'f' | 'tc' | 'qc' | 'allowable' | 'required' | 'orifice' | 'orificeSill'
    | 'spillR' | 'spillFormula' | 'spillQ' | 'spillType' | 'weirSize' | 'shaftSize' | 'spillSill' | 'hhwl' | 'hwl'
    | 'surface' | 'volume' | 'volumePerHa' | 'sedimentWork' | 'sedimentDone' | 'totalWork' | 'totalDone' | 'crest' | 'damHeight' | 'freeboard',
    string>
  drawing: Record<
    | 'crestWidth' | 'crest' | 'hhwl' | 'hwl' | 'freeboard' | 'damHeight' | 'radius' | 'orifice' | 'orificeSill' | 'bed' | 'foundation'
    | 'pipe' | 'depth' | 'weirWidth' | 'weirHead' | 'orificeB' | 'orificeD', string>
  form6: {
    tests: string[][]; k0: string; facilities: FacilityRow[]
    gravelHead: string; gravelUnit: string
    zones: ZoneRow[]; total: ZoneRow; hasOther: boolean
    treatedRate: string; intensity: string
  } | null
  form7: Record<
    | 'area' | 'years' | 'formula' | 'f' | 'tc' | 'storageArea' | 'maxDepth' | 'capacity' | 'qc' | 'allowable' | 'treated' | 'treatedRate'
    | 'intensity' | 'gravelStorage' | 'storage' | 'depth' | 'orifice' | 'orificeSill' | 'spillR' | 'spillFormula' | 'spillQ' | 'spillSize' | 'spillSill',
    string> | null
  missing: { form: string; items: string[] }[]    // 空欄で出力される項目
  warnings: string[]
}

const fixed = (digits: number) => (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const f1 = fixed(1), f2 = fixed(2), f3 = fixed(3), f0 = fixed(0)
const some = (n: number, f: (n: number) => string) => (n > 0 ? f(n) : '')

const FRACTIONS: [number, string][] = [[1 / 2, '1/2'], [3 / 5, '3/5'], [2 / 3, '2/3'], [3 / 4, '3/4'], [4 / 5, '4/5']]
export function rainfallFormula({ a, b, n }: RainfallCoefficients): string {
  const exponent = FRACTIONS.find(([x]) => Math.abs(x - n) < 1e-9)?.[1] ?? String(n)
  return `${a} / ( t^(${exponent}) ${b < 0 ? '-' : '+'} ${Math.abs(b)} )`
}

export const sectionFlow = (s: RiverSection) => {
  if ([s.areaM2, s.perimeterM, s.slopeInv, s.roughness].some((x) => x <= 0)) return null
  const radiusM = s.areaM2 / s.perimeterM
  const velocityMs = (Math.pow(radiusM, 2 / 3) * Math.sqrt(1 / s.slopeInv)) / s.roughness
  const flowM3s = velocityMs * s.areaM2
  return { radiusM, velocityMs, flowM3s, specific: s.basinKm2 > 0 ? flowM3s / s.basinKm2 : null }   // 比流量 m³/s/km²
}

const FACILITY_LABELS: Record<FacilityType, [string, string]> = {
  pit: ['浸透ます', 'm³/h/個'], trench: ['浸透トレンチ', 'm³/h/m'], pavement: ['透水性舗装', 'm³/h/m²'], other: ['その他', 'm³/h'],
}

function facilityRow({ facility: f, specificM2, factor, unitM3h }: FacilityResult, k0: number, several: boolean): FacilityRow {
  const [label, unit] = FACILITY_LABELS[f.type]
  if (f.type === 'other') return { label, unit, k0: NA, kf: NA, qf: NA, c: NA, alpha: NA, q: f3(unitM3h) }
  const alpha = f.safety || FACILITY_TYPES[f.type].safety
  const size = f.type === 'pavement' ? `H=${f.headM}` : `W=${f.widthM} H=${f.headM}`
  return {
    label: several ? `${label}\n${size}` : label, unit, k0: String(k0), kf: f2(specificM2), qf: f3(specificM2 * k0),
    c: f2(factor / alpha), alpha: Number.isInteger(alpha) ? alpha.toFixed(1) : String(alpha), q: f3(unitM3h),
  }
}

export function buildChibaForms(p: {
  state: AppState; general: GeneralDesign; outlet: OutletResult | null
}): ChibaForms {
  const { state, general: { input, result: g }, outlet } = p
  const { basic, structureInput: pool, formsInput: x } = state
  const { exact, spillway, plan1 } = g
  const planForm = plan1 ? '様式-4' : '様式-5'
  const qcBasis = plan1 ? '' : x.qcBasis        // その1では様式-3を省略できる
  const region = effectiveRegion(basic)!
  const regionName = (years: number) => (region.customYears.includes(years) ? '手入力の式' : region.name)
  const planCoeff = region.coefficients[basic.returnPeriodYears]
  const tc = state.hydrologyInput.concentrationTimeMin
  const qa = basic.allowableDischargeM3s
  const warnings: string[] = []
  const missing: ChibaForms['missing'] = []
  const need = (form: string, items: [string, unknown][]) => {
    const empty = items.filter(([, v]) => !v || (typeof v === 'string' && v.trim() === '')).map(([k]) => k)
    if (empty.length > 0) missing.push({ form, items: empty })
  }
  const elevation = (label: string, text: string) => {
    const v = parseElevation(text)
    if (v === null && text.trim() !== '') warnings.push(`${label}「${text}」を数値として読み取れないため、空欄にしています。`)
    return v
  }

  // 集水面積
  const a = g.basinAreaHa
  if (x.outsideHa > a + 1e-9) warnings.push('地区外流入面積が流域面積を超えています。')
  const a1 = Math.max(0, a - x.outsideHa)
  const developed = a1 + x.directHa
  if (x.directKind === 'none' && x.directHa > 0) warnings.push('直接流出域を「なし」としていますが、直接流出域面積が入力されています。')
  if ((x.directKind === 'altered' || x.directKind === 'unaltered') && x.directHa <= 0) warnings.push('直接流出域があるとしていますが、直接流出域面積が入力されていません。')
  if (x.directKind === 'altered') warnings.push(plan1
    ? '改変のある直接流出域がある場合は、雨水排水計画その1では計画できません（様式-4 注1）。①で厳密計算法を選び、様式-5を作成してください。'
    : '改変のある直接流出域がある場合は、手引 第5条(4) により許容放流量または必要洪水調節容量の算定が変わります。本計算には反映していません。')

  // 様式-1
  const before = [x.before.forest, x.before.field, x.before.residential, x.before.other, x.before.public]
  const beforeSum = before.reduce((s, v) => s + v, 0)
  const uses = x.landUse.filter((r) => r.areaHa > 0)
  const useSum = uses.reduce((s, r) => s + r.areaHa, 0)
  const differs = (v: number) => v > 0 && Math.abs(v - developed) > 0.005
  if (differs(beforeSum)) warnings.push(`開発前の地目別面積の合計 ${f2(beforeSum)} ha が、開発面積 ${f2(developed)} ha と一致していません。`)
  if (differs(useSum)) warnings.push(`開発後の土地利用別面積の合計 ${f2(useSum)} ha が、開発面積 ${f2(developed)} ha と一致していません。`)
  need('様式-1', [
    ['開発地区名称（①基本条件の案件名）', basic.projectName], ['開発の目的', x.purpose], ['開発事業者名', x.developer],
    ['施工期間', x.periodFrom && x.periodTo], ['設計担当者の会社名', x.company], ['所属', x.department], ['担当者氏名', x.designer],
    ['連絡先', x.tel || x.email], ['開発地区所在地', x.address], ['開発前の地目別面積', beforeSum], ['開発後の土地利用別面積', useSum],
    ['放流先河川名', x.river], ['放流先河川の管理者', x.riverManager], ['雨水排水計画の概要', x.overview],
  ])

  // 開発地区からの流出量（様式-2、3）。流出係数は、土地利用別の不浸透面積があればその値による
  const useImpervious = uses.reduce((s, r) => s + r.imperviousHa, 0)
  const [impervious, pervious] = GENERAL_STANDARDS[basic.prefecture].surfaces
  const planRate = (input.areas[impervious.key] ?? 0) / a
  const rate = useImpervious > 0 ? useImpervious / useSum : planRate
  if (uses.some((r) => r.imperviousHa > r.areaHa + 1e-9)) warnings.push('土地利用別の不浸透面積が、その面積を超えています。')
  if (useImpervious > 0 && Math.abs(rate - planRate) > 0.005 && x.outsideHa === 0 && x.directHa === 0) {
    warnings.push(`土地利用別面積から求めた不浸透面積率 ${f3(rate)} が、①基本条件の面積による値 ${f3(planRate)} と一致していません。`)
  }
  const f = rate * impervious.runoff + (1 - rate) * pervious.runoff
  const riverCoeff = region.coefficients[x.riverYears]
  const riverR = riverCoeff ? calcRainfallIntensity(tc, riverCoeff) : null
  const riverQ = riverR === null ? null : calcPeakFlow(f, riverR, developed)

  // 放流先河川の流下能力
  const sections = x.sections.map((s) => ({ s, r: sectionFlow(s) }))
  const specifics = sections.flatMap(({ r }) => (r?.specific ? [r.specific] : []))
  const capacity = qcBasis === 'capacity' && specifics.length > 0 ? Math.min(...specifics) : null
  const adopted = qa > 0 ? qa / a : null
  if (capacity !== null && adopted !== null && adopted > capacity / 100 + 5e-5) {
    warnings.push(`計算に用いた許容放流比流量 ${f3(adopted)} m³/s/ha が、放流先河川の流下能力から求めた値 ${f3(capacity / 100)} m³/s/ha を超えています。①基本条件の許容放流量を見直してください。`)
  }
  if (!plan1) need('様式-2', [
    ['放流先河川の計画規模（流出量の比流量）', riverCoeff], ['直接流出域の有無', x.directKind], ['許容放流比流量の考え方', x.qcBasis],
  ])
  const hasInfiltration = Boolean(exact?.infiltration || exact?.gravel)
  const hasOnsite = Boolean(exact?.onsite)

  let form3: ChibaForms['form3'] = null
  if (qcBasis === 'capacity') {
    const hasTc = x.channelLengthM > 0 && x.velocityMs > 0
    const tcCalc = hasTc ? x.channelLengthM / (60 * x.velocityMs) + x.inletMin : null
    if (tcCalc !== null && Math.abs(Math.max(10, tcCalc) - tc) > 0.5) {
      warnings.push(`流路延長などから求めた洪水到達時間 ${f1(tcCalc)} 分が、②水文計算の ${f1(tc)} 分と一致していません。`)
    }
    if (tcCalc !== null && x.inletMin <= 0) warnings.push('斜面流入時間 t1（5～10分）が入力されていません。')
    need('様式-3', [
      ['放流先河川の断面', specifics.length], ['土地利用別の不浸透面積', useImpervious], ['流路延長と洪水流出速度', hasTc],
    ])
    const cell = (n: number | null | undefined, digits: (n: number) => string) => (n ? digits(n) : '')
    form3 = {
      sections: sections.map(({ s, r }) => [
        s.name, cell(s.widthM, f2), cell(s.areaM2, f2), cell(s.perimeterM, f2), cell(r?.radiusM, f3),
        s.slopeInv > 0 ? `1/${s.slopeInv}` : '', cell(s.roughness, f3), cell(r?.velocityMs, f2), cell(r?.flowM3s, f2),
        cell(s.basinKm2, f2), cell(r?.specific, f2),
      ]),
      minimum: capacity === null ? '' : f2(capacity),
      areaHa: f2(developed), rate: f3(rate), f: f3(f),
      table: uses.map((r) => [r.name, f2(r.areaHa), f2(r.imperviousHa), f3(r.imperviousHa / r.areaHa)]),
      total: useSum > 0 ? [f2(useSum), f2(useImpervious), f3(useImpervious / useSum)] : ['', '', ''],
      tcFormula: hasTc ? `${f1(x.channelLengthM)} / ( 60 × ${x.velocityMs} ) + ${x.inletMin}` : '', tc: f1(tc),
      years: riverCoeff ? String(x.riverYears) : '',
      rainFormula: riverCoeff ? rainfallFormula(riverCoeff) : '', r: riverR === null ? '' : f1(riverR),
      qFormula: riverR === null ? '' : `${f3(f)} × ${f1(riverR)} × ${f2(developed)} / 360`,
      flow: riverQ === null ? '' : f3(riverQ),
      specific: riverQ === null ? '' : f2((riverQ / developed) * 100),
    }
  }

  // 様式-5。HWL は設計水深の水位とし、余裕高は HHWL（掘込み式は HWL）から天端までとする
  const depth = pool.waterDepthM
  const sedimentDepth = exact ? exact.sedimentDepthM : plan1 ? plan1.orifice.sillM : depthForVolume(pool, g.sedimentM3) ?? 0
  const volumeM3 = Math.max(0, calcPoolVolume({ ...pool, waterDepthM: depth }) - g.sedimentM3)
  if (Math.floor(volumeM3 + 1e-6) < g.floodStorageM3) {
    warnings.push(`洪水調節容量 ${f0(Math.floor(volumeM3))} m³ が、必要洪水調節容量 ${f0(g.floodStorageM3)} m³ に足りません。③構造設計を見直してください。`)
  }
  const bed = elevation('調整池底の標高', x.bedTp), foundation = elevation('基礎地盤の標高', x.foundationTp)
  if (isIrregular(pool) && bed !== null) {
    // 池底からの高さで入力した表（池底が 0）は比べない
    const lowest = stageRows(pool)[0]?.elevationM ?? 0
    if (lowest !== 0 && Math.abs(lowest - bed) > 0.005) {
      warnings.push(`調整池底の標高（${f2(bed)} m）が、③構造設計の水面積の表で最も低い標高（${f2(lowest)} m）と違います。`)
    }
  }
  const tp = (h: number) => (bed === null ? '' : f2(bed + h))
  const dam = input.pondType !== 'excavated'
  const headM = spillway?.headM ?? 0
  const crestH = depth + pool.freeboardM
  const damHeight = !dam ? NA : bed === null || foundation === null ? '' : f2(bed + crestH - foundation)
  if (dam && bed !== null && foundation !== null && foundation > bed + crestH) warnings.push('基礎地盤の標高が、堤体の天端高より高くなっています。')
  const shaft = spillway !== null && state.outletInput.shaftSpillway
  const radiusM = input.spillwayWidthM / (2 * Math.PI)      // 越流幅 = 円周
  if (shaft && radiusM < 2 * headM - 1e-9) warnings.push('立坑型洪水吐きの半径が越流水深の2倍より小さくなっています（手引 第8条の解説）。')

  const sedimentOf = (id: string) => GENERAL_STANDARDS[basic.prefecture].sediment.find((s) => s.id === id)!
  const sedimentM3 = (id: string) => {
    const s = sedimentOf(id)
    return g.sediment.id === id ? g.sedimentM3 : Math.ceil(g.sedimentAreaHa * s.rate - 1e-6)
  }
  const work = sedimentM3('construction'), done = sedimentM3(g.sediment.id === 'park' ? 'park' : g.sediment.id === 'completed' ? 'completed' : x.completedSediment)

  const simple = state.dischargeInput
  const designed = exact?.orifices ?? (plan1 ? [plan1.orifice] : null)
  const orifices = designed
    ? designed.map((o) => ({
        size: `${o.shape === 'circle' ? `φ${f3(o.widthM)}` : `${f3(o.widthM)}×${f3(o.heightM)}`}${o.count > 1 ? `（${o.count}個）` : ''}`,
        b: f3(o.widthM), d: f3(o.heightM), sillM: o.sillM,
      }))
    : simple.type === 'weir' ? []
    : [{ size: `φ${f3(simple.orificeDiameterM)}${simple.orificeCount > 1 ? `（${simple.orificeCount}個）` : ''}`, b: f3(simple.orificeDiameterM), d: f3(simple.orificeDiameterM), sillM: sedimentDepth }]
  if (!designed && simple.type !== 'orifice') warnings.push('放流設備の越流堰は、様式-5に記入する欄がないため記載していません。')
  if (orifices.length > 1) warnings.push('オリフィスが複数段のため、様式-5(2)の図には最下段だけを記入しています。')

  const inf = exact?.infiltration?.zones ?? []
  const gravel = exact?.gravel?.design ?? null
  const onsite = exact?.onsite?.design ?? null
  const treated = inf.reduce((s, z) => s + z.design.treatedHa, 0) + (gravel?.areaHa ?? 0)
  const infiltrationM3h = inf.reduce((s, z) => s + z.design.designM3h, 0) + (gravel?.designM3h ?? 0)
  const spillCoeff = spillway && region.coefficients[spillway.returnPeriod]
  const crest = tp(crestH), freeboardM = pool.freeboardM - headM
  const hhwl = spillway ? tp(depth + headM) : NA
  const orificeSills = orifices.map((o) => tp(o.sillM)).filter(Boolean).join('\n')
  need(planForm, [
    ['調整池名称', x.pondName], ...(plan1 ? [['直接流出域の有無', x.directKind]] as [string, unknown][] : []), ['調整池底の標高', bed !== null],
    ...(dam ? [['基礎地盤の標高', foundation !== null], ['堤体の天端幅', x.crestWidthM], ['放流管の口径（④放流設備）', outlet]] as [string, unknown][] : []),
  ])

  const form5: ChibaForms['form5'] = {
    a1: f2(a1), a2: x.outsideHa > 0 ? f2(x.outsideHa) : NA, a: f2(a),
    direct: x.directHa > 0 ? f2(x.directHa) : x.directKind === 'none' ? NA : '',
    directRate: x.directHa > 0 ? f1((x.directHa / developed) * 100) : x.directKind === 'none' ? NA : '',
    treated: hasInfiltration ? f3(treated) : NA,
    treatedRate: hasInfiltration && a1 > 0 ? f1((treated / a1) * 100) : NA,
    meanInfiltration: hasInfiltration && a1 > 0 ? f1(infiltrationM3h / (a1 * 10)) : NA,
    gravelStorage: gravel ? f0(Math.floor(gravel.capacityM3 + 1e-6)) : NA,
    onsiteStorage: onsite ? f0(onsite.storageM3) : NA,
    years: `1 / ${basic.returnPeriodYears}`, formula: `r = ${rainfallFormula(planCoeff)}　（ ${regionName(basic.returnPeriodYears)} ）`,
    f: f3(g.runoff), tc: f1(tc), qc: adopted === null ? '' : f3(adopted), allowable: some(qa, f3), required: f0(g.floodStorageM3),
    orifice: orifices.map((o) => o.size).join('\n') || NA, orificeSill: orifices.length > 0 ? orificeSills : NA,
    spillR: spillway ? f1(spillway.intensityMmhr) : NA,
    spillFormula: spillway && spillCoeff ? `r = ${rainfallFormula(spillCoeff)}（${regionName(spillway.returnPeriod)}）` : '',
    spillQ: spillway ? f2(spillway.dischargeM3s) : NA,
    spillType: !spillway ? NA : shaft ? '立坑型' : '越流堤型',
    weirSize: spillway && !shaft ? `H=${f2(headM)}  L=${f2(input.spillwayWidthM)}` : NA,
    shaftSize: shaft ? `H=${f2(headM)}  R=${f2(radiusM)}` : NA,
    spillSill: spillway ? tp(depth) : NA, hhwl, hwl: tp(depth),
    surface: f0(calcPoolArea({ ...pool, waterDepthM: depth })), volume: f0(Math.floor(volumeM3 + 1e-6)), volumePerHa: f0(volumeM3 / a),
    sedimentWork: f0(work), sedimentDone: f0(done),
    totalWork: f0(Math.floor(volumeM3 + 1e-6) + work), totalDone: f0(Math.floor(volumeM3 + 1e-6) + done),
    crest, damHeight, freeboard: f2(freeboardM),
  }
  if (freeboardM < 0) warnings.push('余裕高が越流水深より小さいため、設計洪水位（HHWL）が天端を超えます。③構造設計の余裕高を見直してください。')
  if (g.sediment.id !== 'construction' && work > g.sedimentM3) {
    warnings.push('計算の堆砂量は完成後の値です。工事中の堆砂量をためる容量は、別に確保できているか確認してください。')
  }

  const m = (s: string) => (s && s !== NA ? `${s} m` : s)
  const drawing: ChibaForms['drawing'] = {
    crestWidth: dam ? m(some(x.crestWidthM, f2)) : NA, crest: m(crest), hhwl: m(hhwl), hwl: m(form5.hwl), freeboard: m(form5.freeboard),
    damHeight: m(damHeight), radius: shaft ? m(f2(radiusM)) : NA,
    orifice: m(orifices[0]?.size ?? NA), orificeSill: orifices[0] ? m(tp(orifices[0].sillM)) : NA,
    bed: m(tp(0)), foundation: !dam ? NA : foundation === null ? '' : m(f2(foundation)),
    pipe: outlet ? `${outlet.diameterMm} mm` : '', depth: m(f2(Math.max(0, depth - sedimentDepth))),
    weirWidth: spillway && !shaft ? m(f2(input.spillwayWidthM)) : NA, weirHead: spillway ? m(f2(headM)) : NA,
    orificeB: m(orifices[0]?.b ?? NA), orificeD: m(orifices[0]?.d ?? NA),
  }

  // 様式-6
  let form6: ChibaForms['form6'] = null
  if (hasInfiltration) {
    const zones: ZoneRow[] = inf.map(({ onsite: isOnsite, design }) => {
      const row: ZoneRow = {
        name: (isOnsite ? x.onsiteSource : x.directZone) || (isOnsite ? 'オンサイト貯留の集水区域' : '調整池へ直接流入する区域'),
        areaHa: design.treatedHa + design.untreatedHa, treatedHa: design.treatedHa, quantity: {}, design: {}, storageM3: 0,
      }
      for (const { facility: { type, quantity }, totalM3h } of design.facilities) {
        row.quantity[type] = (row.quantity[type] ?? 0) + quantity
        row.design[type] = (row.design[type] ?? 0) + totalM3h
      }
      return row
    })
    if (gravel) {
      zones.push({
        name: x.gravelZone || '砕石空隙貯留の集水区域', areaHa: gravel.areaHa, treatedHa: gravel.areaHa,
        quantity: { gravel: gravel.input.planAreaM2 }, design: { gravel: gravel.designM3h }, storageM3: gravel.capacityM3,
      })
    }
    const rest = a - zones.reduce((s, z) => s + z.areaHa, 0)
    if (rest > 0.0005) zones.push({ name: 'その他の区域', areaHa: rest, treatedHa: 0, quantity: {}, design: {}, storageM3: 0 })
    const total: ZoneRow = { name: '計', areaHa: 0, treatedHa: 0, quantity: {}, design: {}, storageM3: 0 }
    for (const z of zones) {
      total.areaHa += z.areaHa; total.treatedHa += z.treatedHa; total.storageM3 += z.storageM3
      for (const k of Object.keys(z.quantity) as QuantityKey[]) {
        total.quantity[k] = (total.quantity[k] ?? 0) + z.quantity[k]!
        total.design[k] = (total.design[k] ?? 0) + z.design[k]!
      }
    }

    // 施設の種類ごとの行。使わない種類も様式どおりに残す。同じ仕様の施設はまとめる
    const used = inf.flatMap((z) => z.design.facilities.map((r) => ({ r, k0: z.design.permeabilityMh })))
    const emptyRow = (label: string, unit: string, alpha: string): FacilityRow => ({ label, unit, k0: NA, kf: NA, qf: NA, c: NA, alpha, q: NA })
    const rowsOf = (type: FacilityType) => {
      const list = used.filter(({ r }) => r.facility.type === type)
      const unique = [...new Map(list.map((v) => [`${v.r.facility.widthM},${v.r.facility.headM},${v.r.facility.safety},${v.r.unitM3h}`, v])).values()]
      const [label, unit] = FACILITY_LABELS[type]
      return unique.length > 0 ? unique.map(({ r, k0 }) => facilityRow(r, k0, unique.length > 1))
        : [emptyRow(label, unit, FACILITY_TYPES[type].safety.toFixed(1))]
    }
    const hasOther = used.some(({ r }) => r.facility.type === 'other')
    const k0s = [...new Set([...used.filter(({ r }) => r.facility.type !== 'other').map((u) => u.k0), ...(gravel ? [gravel.input.permeabilityMh] : [])])]
    form6 = {
      tests: Array.from({ length: MAX_TESTS }, (_, i) => x.tests[i] ?? newTest()).map((t) => [
        t.facility, some(t.headM, f3), some(t.specificM2, f3), some(t.finalM3h, f3),
        t.specificM2 > 0 && t.finalM3h > 0 ? f3(t.finalM3h / t.specificM2) : '',
      ]),
      k0: k0s.join('、'),
      facilities: [
        ...rowsOf('pit'), ...rowsOf('trench'), emptyRow('トラフ＆トレンチ', 'm³/h/m', '1.0'), ...rowsOf('pavement'),
        gravel ? {
          label: '砕石空隙貯留浸透施設', unit: 'm³/h/m²', k0: String(gravel.input.permeabilityMh), kf: f2(gravel.specificM2),
          qf: f3(gravel.specificM2 * gravel.input.permeabilityMh), c: f2(gravel.factor / GRAVEL_SAFETY), alpha: GRAVEL_SAFETY.toFixed(1), q: f3(gravel.unitM3h),
        } : emptyRow('砕石空隙貯留浸透施設', 'm³/h/m²', '1.0'),
        ...(hasOther ? rowsOf('other') : []),
      ],
      gravelHead: gravel ? f2(gravel.headM) : NA, gravelUnit: gravel ? f3(gravel.unitStorageM) : NA,
      zones, total, hasOther,
      treatedRate: `${f3(treated)} / ${f2(developed)} ＝ ${f3(treated / developed)}`,
      intensity: `${f1(infiltrationM3h)} / （ ${f3(treated)} × 10 ） ＝ ${f1(infiltrationM3h / (treated * 10))}`,
    }
    const tested = x.tests.filter((t) => t.specificM2 > 0 && t.finalM3h > 0)
    need('様式-6', [
      ['現地浸透試験の結果', tested.length],
      ...(inf.some((z) => !z.onsite) ? [['土地利用の名称（調整池へ直接流入する区域）', x.directZone]] as [string, unknown][] : []),
      ...(gravel ? [['土地利用の名称（砕石空隙貯留の集水区域）', x.gravelZone]] as [string, unknown][] : []),
    ])
    const k0max = tested.length > 0 ? Math.max(...tested.map((t) => t.finalM3h / t.specificM2)) : null
    if (k0max !== null && k0s.some((k) => k > k0max * 1.005)) warnings.push('設計に用いる飽和透水係数が、入力した浸透試験の最大値を超えています。')
    if (hasOther) warnings.push('「その他」の浸透施設は様式-6に該当する行がないため、行と列を追加しています。')
  }

  // 様式-7
  let form7: ChibaForms['form7'] = null
  if (onsite) {
    const zone = inf.find((z) => z.onsite)?.design ?? null
    const ground = elevation('オンサイト貯留部の地盤高', x.onsiteGroundTp)
    const coeff100 = region.coefficients[100]
    const bank = x.onsiteType === 'bank'
    const r100 = calcRainfallIntensity(tc, coeff100)
    // Q = (f・r − Fr)・A/360。Fr は設計浸透量を集水面積で割った強度
    const q100 = calcPeakFlow(1, Math.max(0, onsite.runoff * r100 - (zone ? zone.designM3h / (onsite.areaHa * 10) : 0)), onsite.areaHa)
    const at = (h: number) => (ground === null ? '' : f2(ground + h))
    const whenBank = (s: string) => (bank ? s : x.onsiteType === '' ? '' : NA)
    form7 = {
      area: f3(onsite.areaHa), years: `1 / ${basic.returnPeriodYears}`, formula: `r = ${rainfallFormula(planCoeff)}　（ ${regionName(basic.returnPeriodYears)} ）`,
      f: f3(onsite.runoff), tc: f1(tc), storageArea: f0(onsite.storageAreaM2), maxDepth: f2(onsite.maxDepthM), capacity: f0(Math.floor(onsite.capacityM3 + 1e-6)),
      qc: f3(onsite.allowableM3s / onsite.areaHa), allowable: f3(onsite.allowableM3s),
      treated: zone ? f3(zone.treatedHa) : NA, treatedRate: zone ? f1((zone.treatedHa / onsite.areaHa) * 100) : NA,
      intensity: zone ? f1(zone.intensityMmhr) : NA, gravelStorage: NA,
      storage: f0(onsite.storageM3), depth: f3(onsite.depthM),
      orifice: `${f3(onsite.orifice.widthM)}×${f3(onsite.orifice.heightM)}`, orificeSill: at(-onsite.gutterDepthM),
      spillR: whenBank(f1(r100)), spillFormula: bank ? `r = ${rainfallFormula(coeff100)}（${regionName(100)}）` : '',
      spillQ: whenBank(f3(q100)), spillSize: whenBank(`H=0.1  L=${f2(q100 / (ONSITE_WEIR_COEFF * Math.pow(0.1, 1.5)))}`),
      spillSill: whenBank(at(onsite.maxDepthM)),
    }
    need('様式-7', [
      ['貯留施設名称', x.onsiteName], ['放流先水路', x.onsiteChannel], ['集水区域の土地利用', x.onsiteSource], ['貯留場所の土地利用', x.onsitePlace],
      ['貯留部の構造形式', x.onsiteType], ['貯留部の地盤高', ground !== null],
    ])
    if (basic.returnPeriodYears > 50) warnings.push('様式-7の計画年超過確率は 1/50～1/10 の範囲とされています。')
  }
  need('様式-8', [['管理者', x.managers], ['維持管理のための方策', x.maintenance]])

  return {
    form1: {
      developedHa: f2(developed), before: beforeSum > 0 ? [...before.map(f2), f2(beforeSum)] : before.map(() => '').concat(''),
      landUse: uses.map((r) => ({ name: r.name, area: f2(r.areaHa), ratio: f1((r.areaHa / useSum) * 100) })), landUseTotal: some(useSum, f2),
    },
    form2: {
      q: riverQ === null ? '' : f3(riverQ / developed), qc: capacity === null ? '' : f3(capacity / 100),
      region: region.name, years: `1 / ${basic.returnPeriodYears}`, formula: rainfallFormula(planCoeff),
      qcAdopted: adopted === null ? '' : f3(adopted), hasInfiltration, hasOnsite,
    },
    plan1: plan1 && { rate: f0(plan1.area.rate) },
    form3, form5, drawing, form6, form7, missing, warnings,
  }
}

export const formNames = (f: ChibaForms) => [
  '様式-1', '様式-2', ...(f.form3 ? ['様式-3'] : []), ...(f.plan1 ? ['様式-4', '様式-5(2)'] : ['様式-5(1)(2)']), ...(f.form6 ? ['様式-6(1)～(3)'] : []), ...(f.form7 ? ['様式-7'] : []), '様式-8',
]
