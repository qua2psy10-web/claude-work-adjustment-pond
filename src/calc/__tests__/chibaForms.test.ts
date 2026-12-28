import { describe, it, expect } from 'vitest'
import { buildChibaForms, newLandUse, newSection, rainfallFormula, sectionFlow } from '../chibaForms'
import { parseElevation } from '../stages'
import { calcGeneral, checkGeneral } from '../general'
import { calcOutlet } from '../outlet'
import { newFacility } from '../infiltration'
import { defaultState, parseProject, serializeProject } from '../../project'
import { GENERAL_STANDARDS } from '../../standards/general'
import { CHIBA_RAINFALL } from '../../standards/rainfall'
import type { AppState } from '../../types'

function build(edit: (s: AppState) => void) {
  const state = defaultState()
  state.basic = { ...state.basic, prefecture: 'chiba', rainfallRegion: 'chiba', returnPeriodYears: 50, allowableDischargeM3s: 0.236 }
  state.hydrologyInput.concentrationTimeMin = 10
  // 記入例の地区: 9.45 ha、流出率 0.852
  state.generalInput.areas = { impervious: 5.9535, pervious: 3.4965 }
  state.generalInput.pondType = 'fill'
  state.generalInput.spillwayWidthM = 10
  state.structureInput = { ...state.structureInput, shape: 'rectangular', bottomWidthM: 35, poolLengthM: 70, waterDepthM: 6, freeboardM: 1.1 }
  edit(state)
  const standard = GENERAL_STANDARDS.chiba
  const { result, errors } = calcGeneral({
    input: state.generalInput, standard, rainfall: CHIBA_RAINFALL.regions.chiba.coefficients, returnPeriod: 50,
    allowableDischargeM3s: state.basic.allowableDischargeM3s, concentrationTimeMin: 10, structure: state.structureInput,
  })
  expect(errors).toEqual([])
  const general = { input: state.generalInput, result: result!, checks: checkGeneral(standard, state.generalInput.pondType, state.structureInput, result!.requiredFreeboardM) }
  const outlet = calcOutlet({ input: { ...state.outletInput, slopeInv: 100 }, allowableM3s: 0.236, dischargeM3s: 0.236, controlled: true, spillwayFlowM3s: null })
  return { forms: buildChibaForms({ state, general, outlet }), result: result! }
}

describe('千葉県の様式に記入する値', () => {
  it('手引の解説 資料-5 の記入例と、共通する条件の値が一致する', () => {
    const { forms: f } = build((s) => {
      s.generalInput.infiltration = {
        ...s.generalInput.infiltration, enabled: true, groundwaterNear: false, permeabilityMh: 0.122, treated: { impervious: 4.343 },
        facilities: [{ ...newFacility('pit'), quantity: 316 }, { ...newFacility('trench'), quantity: 2836 }, { ...newFacility('pavement'), quantity: 6300 }],
      }
      s.formsInput = { ...s.formsInput, riverYears: 50, qcBasis: 'minimum', directKind: 'none' }
    })
    expect(f.form5).toMatchObject({
      a: '9.45', a2: '－', direct: '－', f: '0.852', tc: '10.0', qc: '0.025', allowable: '0.236',
      treated: '4.343', treatedRate: '46.0', sedimentWork: '1,418', sedimentDone: '142', spillR: '175.9', spillType: '越流堤型',
      formula: 'r = 2439 / ( t^(3/4) + 11.9 )　（ 千葉 ）',
    })
    // 記入例の浸透ます 6.66・0.813・0.585、舗装 1.29・0.157・0.014
    const [pit, trench, trough, pavement] = f.form6!.facilities
    expect(pit).toMatchObject({ kf: '6.66', c: '0.90', alpha: '0.8', q: '0.585' })
    expect(Number(pit.qf)).toBeCloseTo(0.813, 2)
    expect(trench.alpha).toBe('1.0')
    expect(trough.q).toBe('－')
    expect(pavement).toMatchObject({ kf: '1.29', c: '0.90', alpha: '0.1', q: '0.014' })
    expect(f.form6!.total.design.pit).toBeCloseTo(184.9, 0)
    expect(f.form6!.treatedRate).toContain('0.460')
    expect(f.form6!.total.areaHa).toBeCloseTo(9.45, 6)
    expect(Number(f.form2.q)).toBeCloseTo(0.331, 2)
    expect(f.form3).toBeNull()
  })

  it('標高・余裕高・総容量が、池の寸法から一貫して求まる', () => {
    const { forms: f, result: g } = build((s) => { s.formsInput = { ...s.formsInput, bedTp: '14.5', foundationTp: '－1.5', crestWidthM: 4 } })
    const hs = g.spillway!.headM, sill = 14.5 + g.exact!.sedimentDepthM
    expect(f.form5).toMatchObject({
      hwl: '20.50', spillSill: '20.50', hhwl: (20.5 + hs).toFixed(2), crest: '21.60', damHeight: '23.10',
      freeboard: (1.1 - hs).toFixed(2), orificeSill: sill.toFixed(2), surface: '2,450',
      volume: (14700 - 1418).toLocaleString('en-US'), totalWork: '14,700',
    })
    expect(f.drawing).toMatchObject({ crestWidth: '4.00 m', foundation: '-1.50 m', depth: `${(20.5 - sill).toFixed(2)} m`, radius: '－' })
    expect(f.missing.find((m) => m.form === '様式-5')!.items).toEqual(['調整池名称'])
  })

  it('掘込み式では堤体と洪水吐きの欄を該当なしとし、立坑型は半径を記入する', () => {
    const cut = build((s) => { s.generalInput.pondType = 'excavated' }).forms
    expect(cut.form5).toMatchObject({ damHeight: '－', spillType: '－', hhwl: '－', freeboard: '1.10', crest: '' })
    const shaft = build((s) => { s.outletInput.shaftSpillway = true }).forms.form5
    expect(shaft.spillType).toBe('立坑型')
    expect(shaft.shaftSize).toContain(`R=${(10 / (2 * Math.PI)).toFixed(2)}`)
    expect(shaft.weirSize).toBe('－')
  })

  it('放流先河川の流下能力は比流量の最小値とし、許容放流比流量との食い違いを知らせる', () => {
    const section = { ...newSection(), name: 'No.1', widthM: 4, areaM2: 6, perimeterM: 7, slopeInv: 400, roughness: 0.03, basinKm2: 5 }
    const r = sectionFlow(section)!
    expect(r.velocityMs).toBeCloseTo((6 / 7) ** (2 / 3) * 0.05 / 0.03, 9)
    const { forms: f } = build((s) => {
      s.formsInput = {
        ...s.formsInput, qcBasis: 'capacity', riverYears: 10, sections: [section, { ...section, basinKm2: 10 }, newSection()],
        landUse: [{ ...newLandUse('宅地'), areaHa: 9.45, imperviousHa: 5.9535 }], channelLengthM: 900, velocityMs: 3, inletMin: 5,
      }
    })
    expect(f.form3).toMatchObject({ minimum: (r.flowM3s / 10).toFixed(2), rate: '0.630', f: '0.852', years: '10' })
    expect(f.form2.qc).toBe((r.flowM3s / 1000).toFixed(3))
    expect(Number(f.form3!.specific) / 100).toBeCloseTo(Number(f.form2.q), 3)
    expect(f.warnings.join()).toContain('流下能力から求めた値')
    expect(f.warnings.join()).not.toContain('洪水到達時間')
  })

  it('オンサイト貯留は、小堤のときだけ洪水吐きを記入する', () => {
    const withType = (onsiteType: 'bank' | 'excavated') => build((s) => {
      s.generalInput.onsite = { ...s.generalInput.onsite, enabled: true, catchment: { impervious: 1 }, storageAreaM2: 4000 }
      s.formsInput = { ...s.formsInput, onsiteType, onsiteGroundTp: '18' }
    }).forms.form7!
    const r = 1610 / (10 ** (2 / 3) + 5.3), q = r / 360
    expect(withType('bank')).toMatchObject({ spillR: r.toFixed(1), spillQ: q.toFixed(3), spillSize: `H=0.1  L=${(q / (1.8 * 0.1 ** 1.5)).toFixed(2)}`, spillSill: '18.30', orificeSill: '17.70' })
    expect(withType('excavated')).toMatchObject({ spillR: '－', spillSize: '－' })
  })

  it('標高は全角や負の値も読み、数値でなければ空欄とする', () => {
    expect([' １４．５ ', '-0.8', '－０．８', '0', '', 'TP14', '1.2.3'].map(parseElevation)).toEqual([14.5, -0.8, -0.8, 0, null, null, null])
    expect(rainfallFormula({ a: 530, b: -0.4, n: 0.5 })).toBe('530 / ( t^(1/2) - 0.4 )')
  })

  it('様式の入力も案件ファイルに保存され、以前のファイルは空欄で補う', () => {
    const s = defaultState()
    s.formsInput = { ...s.formsInput, developer: '架空建設', bedTp: '-0.5', landUse: [], sections: [newSection()], qcBasis: 'capacity' }
    expect(parseProject(serializeProject(s)).project).toEqual({ state: s, invalid: [], missing: [] })
    const old = JSON.parse(serializeProject(s))
    delete old.input.formsInput
    const { project } = parseProject(JSON.stringify(old))
    expect(project!.state.formsInput).toEqual(defaultState().formsInput)
    expect(project!.missing).toEqual(['県の様式'])
  })
})
