import {
  MAX_LAND_USE, MAX_SECTIONS, MAX_TESTS, ONSITE_TYPE_LABELS, defaultChibaForms, newLandUse, newSection, newTest,
} from './calc/chibaForms'
import { defaultForestInput } from './calc/forest'
import { MAX_FLOOD_POINTS, newFloodPoint } from './calc/forestFlood'
import { MAX_EXTRA_PERIODS, defaultGeneralInput, type PeriodAllowable } from './calc/general'
import { MAX_UPPER_ORIFICES, ORIFICE_SHAPE_LABELS, newUpperOrifice } from './calc/orifice'
import { defaultOutletInput } from './calc/outlet'
import { CHANNEL_SHAPE_LABELS, MAX_CHANNELS, newChannel } from './calc/channel'
import { defaultTochigiForm } from './calc/tochigiForm'
import { MAX_STAGES, newStage } from './calc/stages'
import { FACILITY_TYPES, newFacility, type Facility } from './calc/infiltration'
import { availablePeriods, defaultCustomRainfall, MAX_CUSTOM_ROWS, newCustomRow, planPeriods } from './standards/customRainfall'
import { DAM_TYPE_LABELS, PERMEABILITY_LABELS } from './standards/forest'
import { GENERAL_STANDARDS } from './standards/general'
import { prefectureStandards } from './standards/ibaraki'
import { INVERT_SIDE_LABELS, defaultWorksInput } from './drawings/works'
import type { AppState } from './types'

// 入力内容の保存と読み込み。保存するのは入力値だけで、計算結果は読み込み後に計算し直す

const APP_ID = 'choseichi-design'
const FORMAT_VERSION = 1
const STORAGE_KEY = 'choseichi-design:autosave'
export const MAX_FILE_BYTES = 1_000_000

export const defaultState = (): AppState => ({
  basic: {
    basis: 'general',
    projectName: '',
    prefecture: 'ibaraki',
    rainfallRegion: 'mito',
    customRainfall: defaultCustomRainfall(),
    basinAreaHa: 0,
    returnPeriodYears: GENERAL_STANDARDS.ibaraki.standardReturnPeriod,
    allowableDischargeM3s: 0,
  },
  forestInput: defaultForestInput(),
  generalInput: defaultGeneralInput(),
  hydrologyInput: { concentrationTimeMin: 30 },
  structureInput: {
    shape: 'trapezoidal',
    bottomWidthM: 5,
    poolLengthM: 20,
    waterDepthM: 2.0,
    slopeRatio: 1.5,
    stages: [],
    lining: 'concrete',
    freeboardM: 0.3,
  },
  dischargeInput: {
    type: 'orifice',
    orificeDiameterM: 0.2,
    orificeCount: 1,
    weirLengthM: 1.0,
  },
  outletInput: defaultOutletInput(),
  worksInput: defaultWorksInput(),
  formsInput: defaultChibaForms(),
  tochigiForm: defaultTochigiForm(),
})

const SECTION_LABELS: Record<keyof AppState, string> = {
  basic: '基本条件', generalInput: '流域・調整池の条件', forestInput: '林地開発許可基準の条件',
  hydrologyInput: '水文計算', structureInput: '構造設計', dischargeInput: '放流設備', outletInput: '放流管', worksInput: '放流施設の図面', formsInput: '県の様式', tochigiForm: '県の様式',
}

// 選択肢が決まっている項目
const CHOICES: Record<string, readonly string[]> = {
  'basic.basis': ['general', 'forest'],
  'basic.prefecture': Object.keys(prefectureStandards),
  'forestInput.permeability': Object.keys(PERMEABILITY_LABELS),
  'forestInput.channels[].shape': Object.keys(CHANNEL_SHAPE_LABELS),
  'forestInput.damType': Object.keys(DAM_TYPE_LABELS),
  'generalInput.pondType': Object.keys(DAM_TYPE_LABELS),
  'generalInput.storageMethod': ['exact', 'simplified', 'plan1'],
  'generalInput.fillMaterial': ['', ...(GENERAL_STANDARDS.ibaraki.fillMaterials?.map((m) => m.id) ?? [])],
  'generalInput.plan1Area': ['', ...(GENERAL_STANDARDS.chiba.plan1?.areas.map((a) => a.id) ?? [])],
  'generalInput.orificeShape': Object.keys(ORIFICE_SHAPE_LABELS),
  'generalInput.upperOrifices[].shape': Object.keys(ORIFICE_SHAPE_LABELS),
  'structureInput.shape': ['rectangular', 'trapezoidal', 'irregular'],
  'structureInput.lining': ['concrete', 'stone', 'block', 'grass'],
  'worksInput.invertSide': Object.keys(INVERT_SIDE_LABELS),
  'dischargeInput.type': ['orifice', 'weir', 'both'],
  'formsInput.directKind': ['', 'altered', 'unaltered', 'none'],
  'formsInput.policy': ['plan2', 'temporary'],
  'formsInput.qcBasis': ['', 'capacity', 'minimum'],
  'formsInput.completedSediment': ['completed', 'park'],
  'formsInput.onsiteType': Object.keys(ONSITE_TYPE_LABELS),
}

// 行数の決まっていない表。1行の初期値と行数の上限
const LISTS: Record<string, { row: () => object; max: number }> = {
  'basic.customRainfall.rows': { row: newCustomRow, max: MAX_CUSTOM_ROWS },
  'generalInput.upperOrifices': { row: newUpperOrifice, max: MAX_UPPER_ORIFICES },
  'forestInput.channels': { row: newChannel, max: MAX_CHANNELS },
  'forestInput.floodPoints': { row: newFloodPoint, max: MAX_FLOOD_POINTS },
  'structureInput.stages': { row: newStage, max: MAX_STAGES },
  'formsInput.landUse': { row: newLandUse, max: MAX_LAND_USE },
  'formsInput.sections': { row: newSection, max: MAX_SECTIONS },
  'formsInput.tests': { row: newTest, max: MAX_TESTS },
}

const EXTRA_PERIODS = Object.values(prefectureStandards).flatMap((s) => s.availableReturnPeriods)

// 後から加えた項目のうち、ないことを知らせる必要がないもの（初期値が「使っていない」「空欄」で、計算結果が変わらない）
const OPTIONAL = ['basic.customRainfall', 'tochigiForm', 'forestInput.channels', 'forestInput.riverSpecific']

// 計算が終わらなくなるような値を受け付けない
const MAX_NUMBER = 1e7
const isNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_NUMBER
const isSigned = (v: unknown) => typeof v === 'number' && isNumber(Math.abs(v))
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export interface ParsedProject {
  state: AppState
  invalid: string[]   // 読み取れず初期値にした項目がある区分
  missing: string[]   // 値がなく初期値にした項目がある区分（以前の版で保存したファイルなど）
}

export type ParseResult = { project: ParsedProject; error: null } | { project: null; error: string }

// 初期値と同じ形になるように値を取り込む。形の合わない値は初期値のままとし、その場所を記録する
function conform(base: unknown, data: unknown, path: string, invalid: string[], missing: string[]): unknown {
  if (data === undefined) {
    if (!OPTIONAL.includes(path)) missing.push(path)
    return base
  }
  const reject = () => {
    invalid.push(path)
    return base
  }
  if (path === 'basic.customRainfall.rows[].b') return isSigned(data) ? data : reject()
  if (typeof base === 'number') return isNumber(data) ? data : reject()
  if (typeof base === 'boolean') return typeof data === 'boolean' ? data : reject()
  if (typeof base === 'string') {
    return typeof data === 'string' && (!CHOICES[path] || CHOICES[path].includes(data)) ? data : reject()
  }
  if (path === 'generalInput.infiltration.facilities') {
    if (!Array.isArray(data)) return reject()
    return data.flatMap((d): Facility[] => {
      if (!isObject(d) || typeof d.type !== 'string' || !Object.hasOwn(FACILITY_TYPES, d.type)) {
        invalid.push(path)
        return []
      }
      return [conform(newFacility(d.type as Facility['type']), d, `${path}[]`, invalid, missing) as Facility]
    })
  }
  if (LISTS[path]) {
    const { row, max } = LISTS[path]
    if (!Array.isArray(data)) return reject()
    if (data.length > max) invalid.push(path)
    return data.slice(0, max).map((d) => conform(row(), d, `${path}[]`, invalid, missing))
  }
  if (path === 'generalInput.extraPeriods') {
    if (!Array.isArray(data)) return reject()
    if (data.length > MAX_EXTRA_PERIODS) invalid.push(path)
    return data.slice(0, MAX_EXTRA_PERIODS).flatMap((d): PeriodAllowable[] => {
      // 確率年は初期値で補えないため、読めなければその行を除く
      if (!isObject(d) || !Number.isInteger(d.returnPeriodYears)) {
        invalid.push(path)
        return []
      }
      return [conform({ returnPeriodYears: 0, allowableM3s: 0 }, d, `${path}[]`, invalid, missing) as PeriodAllowable]
    })
  }
  if (!isObject(base) || !isObject(data)) return reject()

  const keys = Object.keys(base)
  // 区分ごとの面積（初期値は空）。知っている区分だけを取り込む
  if (keys.length === 0) {
    const known = Object.values(GENERAL_STANDARDS).flatMap((s) => s.surfaces.map((c) => c.key))
    return Object.fromEntries(Object.entries(data).filter(([k, v]) => {
      const ok = known.includes(k) && isNumber(v)
      if (!ok) invalid.push(path)
      return ok
    }))
  }
  return Object.fromEntries(keys.map((k) =>
    [k, conform(base[k], Object.hasOwn(data, k) ? data[k] : undefined, path ? `${path}.${k}` : k, invalid, missing)]))
}

const sectionsOf = (paths: string[]) =>
  [...new Set(paths.map((p) => SECTION_LABELS[p.split('.')[0] as keyof AppState]))]

export function serializeProject(state: AppState, savedAt = new Date()): string {
  return JSON.stringify({ app: APP_ID, version: FORMAT_VERSION, savedAt: savedAt.toISOString(), input: state }, null, 2)
}

export function parseProject(text: string): ParseResult {
  const fail = (error: string): ParseResult => ({ project: null, error })
  let file: unknown
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return fail('案件ファイルとして読み取れません。このアプリで保存したファイル（.json）を選んでください。')
  }
  if (!isObject(file) || file.app !== APP_ID || !isObject(file.input) || !isNumber(file.version)) {
    return fail('このアプリで保存した案件ファイルではありません。')
  }
  if (file.version > FORMAT_VERSION) {
    return fail('新しい版のアプリで保存されたファイルです。ページを再読み込みしてから開き直してください。')
  }

  const invalid: string[] = [], missing: string[] = []
  const state = conform(defaultState(), file.input, '', invalid, missing) as AppState

  // 他の項目との組み合わせで決まる値
  const { basic } = state
  const standard = prefectureStandards[basic.prefecture]
  if (!Object.hasOwn(standard.rainfall.regions, basic.rainfallRegion)) {
    basic.rainfallRegion = Object.keys(standard.rainfall.regions)[0]
    invalid.push('basic.rainfallRegion')
  }
  if (standard.forestOnly && basic.basis !== 'forest') {
    basic.basis = 'forest'
    invalid.push('basic.basis')
  }
  const periods = planPeriods(basic)
  if (!periods.includes(basic.returnPeriodYears)) {
    basic.returnPeriodYears = basic.basis === 'forest' ? 30 : GENERAL_STANDARDS[basic.prefecture].standardReturnPeriod
    invalid.push('basic.returnPeriodYears')
  }
  const extraPeriods = state.generalInput.extraPeriods.filter((x) => [...EXTRA_PERIODS, ...availablePeriods(basic)].includes(x.returnPeriodYears))
  if (extraPeriods.length < state.generalInput.extraPeriods.length) {
    state.generalInput.extraPeriods = extraPeriods
    invalid.push('generalInput.extraPeriods')
  }
  const { sedimentOption } = state.generalInput
  if (sedimentOption !== '' && !GENERAL_STANDARDS[basic.prefecture]?.sediment.some((s) => s.id === sedimentOption)) {
    state.generalInput.sedimentOption = ''
    invalid.push('generalInput.sedimentOption')
  }
  const tc = state.hydrologyInput.concentrationTimeMin
  if (tc < 0 || tc > 1440) {
    state.hydrologyInput.concentrationTimeMin = defaultState().hydrologyInput.concentrationTimeMin
    invalid.push('hydrologyInput.concentrationTimeMin')
  }
  return { project: { state, invalid: sectionsOf(invalid), missing: sectionsOf(missing) }, error: null }
}

// 案件名と日付からファイル名を作る。ファイル名に使えない文字は置き換える
export function projectFileName(projectName: string, date = new Date()): string {
  const unsafe = /[\\/:*?"<>|]/g
  const name = Array.from(projectName, (c) => (c < ' ' ? '_' : c)).join('').replace(unsafe, '_').trim().slice(0, 80)
  const ymd = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('')
  return `${name || '調整池'}_${ymd}.json`
}

// 自動保存（このブラウザの中だけ）。保存できない設定のブラウザでは false を返す
export function autosave(state: AppState): boolean {
  try {
    if (JSON.stringify(state) === JSON.stringify(defaultState())) window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, serializeProject(state))
    return true
  } catch {
    return false
  }
}

export function loadAutosave(): ParseResult | null {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY)
    return text === null ? null : parseProject(text)
  } catch {
    return null
  }
}
