import { describe, expect, it } from 'vitest'
import { defaultState, parseProject, serializeProject } from '../../project'
import { tochigiStandard } from '../../standards/tochigi'
import { FOREST_STANDARDS, type DamType } from '../../standards/forest'
import { calcDischargeResult } from '../discharge'
import { calcForest } from '../forest'
import { calcStructureResult } from '../structure'
import { buildTochigiForm, type TochigiFormInput } from '../tochigiForm'

// 矢板 30年: r = a/(t+b)。直方体の池 20×50×2.5 m
function build(damType: DamType, extra: Partial<TochigiFormInput> = {}, edit: (s: ReturnType<typeof defaultState>) => void = () => {}) {
  const state = defaultState()
  Object.assign(state.basic, { basis: 'forest', prefecture: 'tochigi', rainfallRegion: 'yaita', returnPeriodYears: 30 })
  const f = state.forestInput
  Object.assign(f, { damType, spillwayWidthM: 4, downstreamCapacityM3s: 5, downstreamAreaHa: 100, sedimentRate: 200 })
  f.areas.before.forest = f.areas.during.bare = f.areas.after.bare = 2
  Object.assign(state.structureInput, { shape: 'rectangular', bottomWidthM: 20, poolLengthM: 50, waterDepthM: 2.5, freeboardM: 1.2 })
  Object.assign(state.dischargeInput, { type: 'orifice', orificeDiameterM: 0.15, orificeCount: 2 })
  Object.assign(state.tochigiForm, extra)
  edit(state)
  const { result } = calcForest(f, tochigiStandard.rainfall.regions.yaita.coefficients, 30, FOREST_STANDARDS.tochigi.rules)
  const structure = calcStructureResult({ ...state.structureInput, requiredStorageM3: result!.requiredStorageM3 })
  const discharge = calcDischargeResult({ ...state.dischargeInput, waterDepthM: 2.5, sillM: 0.4, allowableDischargeM3s: result!.allowableDischargeM3s })
  const form = buildTochigiForm({ state, forest: { input: f, result: result! }, structure, discharge })
  const value = (title: string, item: string) => form.sections.find((s) => s.title.startsWith(title))!.rows.find((r) => r.item === item)!.value
  return { form, value, result: result!, state }
}

describe('栃木県 調整池計画諸元一覧表', () => {
  it('手引の参考様式4と同じ項目が同じ順に並ぶ', () => {
    expect(build('fill').form.sections.flatMap((s) => s.rows.map((r) => r.item))).toEqual([
      '流域面積', '流出係数', '洪水到達時間', '比流量', '許容放流量', 'タイプ', '堤高', '堤頂幅', '余裕高',
      '計画水深', '堆積深', '調節容量', '堆積量', '農業用水量', '放流量', 'オリフィス形状', 'スクリーン形状', '計画流量', '越流水深', '越流形状',
    ])
  })

  it('計算結果を記入する', () => {
    const { value, result } = build('fill', { pondName: '1号', damHeightM: 6.5, crestWidthM: 4, screen: '目開き 50' })
    expect(value('', '流域面積')).toBe('2.000 ha\n（0.02000 km²）')
    expect(value('', '許容放流量')).toBe('0.100')        // 5 × 2 / 100
    expect(value('', '比流量')).toBe('5.000')            // 5 m³/s ÷ 1 km²
    expect(value('堤体', '堤高')).toBe('6.50')
    expect(value('貯留部', '堆積量')).toBe('400')        // 2 ha × 200
    expect(value('貯留部', '堆積深')).toBe('0.40')       // 400 ÷ (20 × 50)
    expect(value('貯留部', '調節容量')).toBe('2,100')    // 2500 − 400
    expect(value('放流', 'オリフィス形状')).toBe('円形 φ15.0\n2 個')
    expect(value('洪水吐', '計画流量')).toBe(result.spillway!.dischargeM3s.toFixed(3))
    expect(value('洪水吐', '越流形状')).toBe('長方形\n幅 4.00')
  })

  it('掘込式は堤高と堤頂幅を「－」とし、洪水吐は入力した値だけを載せる', () => {
    const empty = build('excavated')
    expect(empty.value('堤体', '堤高')).toBe('－')
    expect(empty.form.missing).toEqual(['調整池の名称', '放流施設 スクリーン形状', '洪水吐（余水吐） 計画流量', '洪水吐（余水吐） 越流水深', '洪水吐（余水吐） 越流形状'])
    const filled = build('excavated', { spillwayFlowM3s: 1.5, spillwayHeadM: 0.4, spillwayShape: '幅 3.00' })
    expect(filled.value('洪水吐', '計画流量')).toBe('1.500')
    expect(filled.value('洪水吐', '越流形状')).toBe('幅 3.00')
  })

  it('農業用水量を調節容量から差し引き、計算に見込んでいないことを知らせる', () => {
    const { value, form } = build('fill', { irrigationM3: 2000 })
    expect(value('貯留部', '調節容量')).toBe('100')
    expect(form.warnings.join()).toMatch(/調節容量が必要な容量に足りません.*農業用水量は/)
  })

  it('越流堰だけのときは、オリフィスを「－」として堰の長さを備考に書く', () => {
    const { value, form } = build('fill', {}, (s) => { s.dischargeInput.type = 'weir' })
    expect(value('放流', 'オリフィス形状')).toBe('－')
    expect(form.sections[3].rows[1].note).toBe('越流堰 長さ 1.00 m')
  })

  it('入力を保存し、ない場合は知らせずに補う', () => {
    const { state } = build('fill', { pondName: '1号', damHeightM: 6.5 })
    expect(parseProject(serializeProject(state)).project).toMatchObject({ invalid: [], missing: [], state: { tochigiForm: state.tochigiForm } })
    const file = JSON.parse(serializeProject(state))
    delete file.input.tochigiForm
    expect(parseProject(JSON.stringify(file)).project).toMatchObject({ invalid: [], missing: [], state: { tochigiForm: { pondName: '' } } })
  })
})
