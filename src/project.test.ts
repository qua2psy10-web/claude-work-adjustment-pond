import { describe, it, expect, vi } from 'vitest'
import { autosave, defaultState, loadAutosave, parseProject, projectFileName, serializeProject } from './project'
import { newFacility } from './calc/infiltration'
import { newFloodPoint } from './calc/forestFlood'
import { newUpperOrifice } from './calc/orifice'
import type { AppState } from './types'

function sample(): AppState {
  const s = defaultState()
  s.basic = { ...s.basic, projectName: '架空団地', prefecture: 'chiba', rainfallRegion: 'katsuura', returnPeriodYears: 50, allowableDischargeM3s: 0.05 }
  s.generalInput = {
    ...s.generalInput, areas: { impervious: 1.4, pervious: 0.6 }, capRunoff: true, sedimentOption: 'completed',
    infiltration: { ...s.generalInput.infiltration, enabled: true, treated: { impervious: 0.4 }, facilities: [{ ...newFacility('other'), unitM3h: 1.5, quantity: 3, onsite: true }] },
    onsite: { ...s.generalInput.onsite, enabled: true, catchment: { impervious: 0.5 }, storageAreaM2: 4000 },
  }
  s.forestInput.areas.before.forest = 3
  return s
}

// 保存したファイルの中身を書き換えて読み込む
function edited(edit: (file: any) => void) {
  const file = JSON.parse(serializeProject(sample()))
  edit(file)
  return parseProject(JSON.stringify(file))
}

describe('案件ファイル', () => {
  it('保存した入力をそのまま復元する（BOM が付いていても読める）', () => {
    const text = serializeProject(sample())
    expect(parseProject(text)).toEqual({ project: { state: sample(), invalid: [], missing: [] }, error: null })
    expect(parseProject('\uFEFF' + text).project!.state).toEqual(sample())
    expect(parseProject(serializeProject(defaultState())).project!.state).toEqual(defaultState())
  })

  it('別の形式・壊れたファイル・新しい版のファイルは開かない', () => {
    for (const text of ['', '{', 'null', '[]', '{"app":"other"}', '{"app":"choseichi-design","version":1}']) {
      expect(parseProject(text).project).toBeNull()
    }
    expect(edited((f) => { f.version = 99 }).error).toContain('新しい版')
  })

  it('以前の版で保存され、後から追加された項目がなければ初期値で補う', () => {
    const { project } = edited((f) => { delete f.input.generalInput.onsite; delete f.input.generalInput.infiltration.facilities[0].onsite })
    expect(project!.state.generalInput.onsite).toEqual(defaultState().generalInput.onsite)
    expect(project!.state.generalInput.infiltration.facilities[0]).toMatchObject({ unitM3h: 1.5, onsite: false })
    expect(project!.missing).toEqual(['流域・調整池の条件'])
    expect(project!.invalid).toEqual([])
  })

  it('オリフィスの形状と段を復元し、項目のない以前のファイルは矩形1段として読む', () => {
    const upper = { ...newUpperOrifice(), shape: 'circle' as const, sillM: 1.5, diameterM: 0.2 }
    const saved = edited((f) => { Object.assign(f.input.generalInput, { orificeShape: 'circle', orificeDiameterM: 0.3, upperOrifices: [upper] }) })
    expect(saved.project!.state.generalInput).toMatchObject({ orificeShape: 'circle', orificeDiameterM: 0.3, upperOrifices: [upper] })
    expect([saved.project!.invalid, saved.project!.missing]).toEqual([[], []])
    const old = edited((f) => {
      const g = f.input.generalInput
      delete g.orificeShape; delete g.orificeDiameterM; delete g.upperOrifices
      g.orificeWidthM = 0.2; g.orificeHeightM = 0.25
    })
    expect(old.project!.state.generalInput).toMatchObject({ orificeShape: 'rect', orificeWidthM: 0.2, orificeHeightM: 0.25, upperOrifices: [] })
    expect(old.project!.invalid).toEqual([])
  })

  it('確率年ごとの許容放流量を復元し、項目のない以前のファイルは追加なしとして読む', () => {
    const extraPeriods = [{ returnPeriodYears: 10, allowableM3s: 0.03 }, { returnPeriodYears: 30, allowableM3s: 0 }]
    const saved = edited((f) => { f.input.generalInput.extraPeriods = extraPeriods }).project!
    expect(saved.state.generalInput.extraPeriods).toEqual(extraPeriods)
    expect([saved.invalid, saved.missing]).toEqual([[], []])
    const old = edited((f) => { delete f.input.generalInput.extraPeriods }).project!
    expect(old.state.generalInput.extraPeriods).toEqual([])
    expect(old.invalid).toEqual([])
  })

  it('水害の防止の地点を復元し、項目のない以前のファイルは地点なしとして読む', () => {
    const floodPoints = [{ name: '大橋地点', areaHa: 60, runoffC: 0.5, concentrationTimeMin: 30, capacityM3s: 7, returnPeriodYears: 0, required: true }]
    const saved = edited((f) => { f.input.forestInput.floodPoints = floodPoints }).project!
    expect(saved.state.forestInput.floodPoints).toEqual(floodPoints)
    expect([saved.invalid, saved.missing]).toEqual([[], []])
    const old = edited((f) => { delete f.input.forestInput.floodPoints }).project!
    expect(old.state.forestInput.floodPoints).toEqual([])
    expect(old.invalid).toEqual([])
  })

  it.each<[string, (i: any) => void, string]>([
    ['多すぎる下流の地点', (i) => { i.forestInput.floodPoints = Array(9).fill(newFloodPoint()) }, '林地開発許可基準の条件'],
    ['壊れた下流の地点', (i) => { i.forestInput.floodPoints = [null] }, '林地開発許可基準の条件'],
    ['対応していない追加の確率年', (i) => { i.generalInput.extraPeriods = [{ returnPeriodYears: 7, allowableM3s: 1 }] }, '流域・調整池の条件'],
    ['負の追加の許容放流量', (i) => { i.generalInput.extraPeriods = [{ returnPeriodYears: 10, allowableM3s: -1 }] }, '流域・調整池の条件'],
    ['多すぎる追加の確率年', (i) => { i.generalInput.extraPeriods = Array(9).fill({ returnPeriodYears: 10, allowableM3s: 1 }) }, '流域・調整池の条件'],
    ['知らないオリフィスの形状', (i) => { i.generalInput.orificeShape = 'star' }, '流域・調整池の条件'],
    ['知らない2段目の形状', (i) => { i.generalInput.upperOrifices = [{ ...newUpperOrifice(), shape: 'star' }] }, '流域・調整池の条件'],
    ['壊れた2段目', (i) => { i.generalInput.upperOrifices = [null] }, '流域・調整池の条件'],
    ['多すぎる段', (i) => { i.generalInput.upperOrifices = Array(9).fill(newUpperOrifice()) }, '流域・調整池の条件'],
    ['負の面積', (i) => { i.generalInput.areas.impervious = -1 }, '流域・調整池の条件'],
    ['知らない区分', (i) => { i.generalInput.areas.foo = 1 }, '流域・調整池の条件'],
    ['文字の数値', (i) => { i.structureInput.waterDepthM = '3' }, '構造設計'],
    ['大きすぎる数値', (i) => { i.structureInput.poolLengthM = 1e300 }, '構造設計'],
    ['対応していない県', (i) => { i.basic.prefecture = 'tokyo' }, '基本条件'],
    ['組み込みの名前の県', (i) => { i.basic.prefecture = 'constructor' }, '基本条件'],
    ['県と合わない地域', (i) => { i.basic.rainfallRegion = 'mito' }, '基本条件'],
    ['対応していない確率年', (i) => { i.basic.returnPeriodYears = 40 }, '基本条件'],
    ['壊れた手入力の式', (i) => { i.basic.customRainfall.rows = [{ returnPeriodYears: 50, a: -1, n: 1, b: -0.1 }] }, '基本条件'],
    ['多すぎる手入力の式', (i) => { i.basic.customRainfall.rows = Array(9).fill({ returnPeriodYears: 50, a: 1, n: 1, b: 1 }) }, '基本条件'],
    ['対応していない基準の県', (i) => { i.basic.prefecture = 'tochigi' }, '基本条件'],
    ['県と合わない堆砂量の区分', (i) => { i.generalInput.sedimentOption = 'large' }, '流域・調整池の条件'],
    ['長すぎる到達時間', (i) => { i.hydrologyInput.concentrationTimeMin = 3015 }, '水文計算'],
    ['知らない浸透施設', (i) => { i.generalInput.infiltration.facilities.push({ type: 'toString' }) }, '流域・調整池の条件'],
    ['オブジェクトでない区分', (i) => { i.dischargeInput = [] }, '放流設備'],
  ])('%s は初期値にして、その区分を知らせる', (_, edit, section) => {
    const { project, error } = edited((f) => edit(f.input))
    expect(error).toBeNull()
    expect(project!.invalid).toContain(section)
    // 直した結果は、もう一度保存して読み込んでも変わらない
    const again = parseProject(serializeProject(project!.state)).project!
    expect(again).toEqual({ state: project!.state, invalid: [], missing: [] })
  })

  it('手入力の降雨強度式を保存し、ない場合は知らせずに補う', () => {
    const customRainfall = { regionKey: 'chiba/katsuura', source: '県の回答', rows: [{ returnPeriodYears: 80, a: 500, n: 0.5, b: -0.2 }] }
    const saved = edited((f) => {
      f.input.basic = { ...f.input.basic, customRainfall, returnPeriodYears: 80 }
      f.input.generalInput.extraPeriods = []
    }).project!
    expect(saved.invalid).toEqual([])
    expect(saved.state.basic).toMatchObject({ customRainfall, returnPeriodYears: 80 })
    const old = edited((f) => { delete f.input.basic.customRainfall }).project!
    expect(old).toMatchObject({ invalid: [], missing: [] })
    expect(old.state.basic.customRainfall.rows).toEqual([])
  })

  it('ファイル名に使えない文字を置き換える', () => {
    const date = new Date(2026, 0, 5)
    expect(projectFileName('A/B:団地', date)).toBe('A_B_団地_20260105.json')
    expect(projectFileName('  ', date)).toBe('調整池_20260105.json')
  })
})

describe('自動保存', () => {
  it('入力を復元し、初期状態に戻すと保存した内容も消える', () => {
    expect(loadAutosave()).toBeNull()
    expect(autosave(sample())).toBe(true)
    expect(loadAutosave()!.project!.state).toEqual(sample())
    autosave(defaultState())
    expect(loadAutosave()).toBeNull()
  })

  it('保存できないブラウザでは false を返す', () => {
    const spy = vi.spyOn(Object.getPrototypeOf(window.localStorage), 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(autosave(sample())).toBe(false)
    spy.mockRestore()
  })
})
