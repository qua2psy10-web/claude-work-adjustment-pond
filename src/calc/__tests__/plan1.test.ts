import { describe, it, expect } from 'vitest'
import { calcGeneral, defaultGeneralInput, checkGeneral, type GeneralInput } from '../general'
import { buildChibaForms, formNames } from '../chibaForms'
import { plan1DischargeResult } from '../discharge'
import { defaultState, parseProject, serializeProject } from '../../project'
import { GENERAL_STANDARDS } from '../../standards/general'
import { CHIBA_RAINFALL } from '../../standards/rainfall'
import type { StructureInput } from '../../types'

const pond: StructureInput = { shape: 'rectangular', bottomWidthM: 30, poolLengthM: 50, waterDepthM: 3, slopeRatio: 1.5, stages: [], lining: 'concrete', freeboardM: 1.2 }

const run = (input: Partial<GeneralInput>, structure = pond, pref = 'chiba') => calcGeneral({
  input: { ...defaultGeneralInput(), areas: { impervious: 2, pervious: 1, developed: 3 }, storageMethod: 'plan1', plan1Area: '1300', ...input },
  standard: GENERAL_STANDARDS[pref], rainfall: CHIBA_RAINFALL.regions.chiba.coefficients, returnPeriod: 50,
  allowableDischargeM3s: 0, concentrationTimeMin: 10, structure,
})

describe('雨水排水計画その1（千葉県の手引 第4条）', () => {
  it('地域別の容量と 0.025 m³/s/ha から、容量と許容放流量を求める', () => {
    // 3 ha: 堆砂量 150 × 3 = 450 m³
    for (const [id, volume] of [['1300', 3900], ['1450', 4350], ['1600', 4800]] as const) {
      const r = run({ plan1Area: id }).result!
      expect([r.floodStorageM3, r.sedimentM3, r.requiredStorageM3]).toEqual([volume, 450, volume + 450])
      expect(r.plan1!.allowableM3s).toBeCloseTo(0.075, 10)
      expect(r.exact).toBeNull()
    }
  })

  it('オリフィスは堆砂面を敷高とし、計画高水位で許容放流量以下となる最大の寸法にする', () => {
    const p = run({}).result!.plan1!
    // 堆砂深 450 / (30 × 50) = 0.3 m、h = 2.7 m。様式-4 の式 a = Qc / (C√(2g(h − D/2)))
    expect(p.orifice.sillM).toBeCloseTo(0.3, 4)
    const q = (d: number) => 0.6 * d * d * Math.sqrt(2 * 9.81 * (2.7 - d / 2))
    expect(p.maxOutflowM3s).toBeCloseTo(q(p.orifice.widthM), 4)
    expect(q(p.orifice.widthM)).toBeLessThanOrEqual(0.075)
    expect(q(p.orifice.widthM + 0.001)).toBeGreaterThan(0.075)
    expect(plan1DischargeResult(p).isDischargeOk).toBe(true)
    const circle = run({ orificeShape: 'circle' }).result!.plan1!
    expect(circle.orifice.widthM / p.orifice.widthM).toBeCloseTo(Math.sqrt(4 / Math.PI), 1)

    const big = run({ orificeWidthM: 0.3, orificeHeightM: 0.3 }).result!
    expect(plan1DischargeResult(big.plan1!).isDischargeOk).toBe(false)
    expect(big.warnings.join()).toContain('最大放流量が許容放流量を超えています')
    expect(run({ orificeWidthM: 0.1, orificeHeightM: 0.1 }).result!.warnings.join()).toContain('9 割に届きません')
    expect(run({}).result!.warnings.join()).not.toContain('9 割')
    expect(run({}).result!.condition).toBeNull()
  })

  it('区域が未選択なら計算せず、適用できない条件を知らせる。茨城県では使わない', () => {
    expect(run({ plan1Area: '' }).errors.join()).toContain('区域')
    const w = run({ infiltration: { ...defaultGeneralInput().infiltration, enabled: true } }).result!.warnings.join()
    expect(w).toContain('浸透施設を計画する場合には適用できません')
    expect(w).not.toContain('簡便式')
    expect(run({}, { ...pond, waterDepthM: 0.2 }).result!.warnings.join()).toContain('設計堆砂面が設計水深以上')
    expect(run({}, pond, 'ibaraki').result!.plan1).toBeNull()
  })

  it('不整形な池でも計算でき、水面積の表が足りないときは知らせる', () => {
    const irregular = { ...pond, shape: 'irregular' as const, bottomWidthM: 0, poolLengthM: 0, stages: [{ elevation: '10', areaM2: 1500 }, { elevation: '15', areaM2: 1500 }] }
    // 水面積が一定なら、同じ面積の矩形の池と一致する
    expect(run({}, irregular).result!.plan1!.orifice).toEqual(run({}).result!.plan1!.orifice)
    expect(run({}, { ...irregular, stages: [] }).errors.join()).toContain('③構造設計の池の形状')
  })

  it('様式-4 を作成し、様式-3 と 5(1) は作成しない', () => {
    const state = defaultState()
    state.basic = { ...state.basic, prefecture: 'chiba', rainfallRegion: 'chiba', returnPeriodYears: 50, allowableDischargeM3s: 0.075 }
    state.hydrologyInput.concentrationTimeMin = 10
    state.structureInput = pond
    state.generalInput = { ...state.generalInput, areas: { impervious: 2, pervious: 1 }, storageMethod: 'plan1', plan1Area: '1300', pondType: 'fill', spillwayWidthM: 6 }
    state.formsInput = { ...state.formsInput, bedTp: '10', qcBasis: 'capacity', directKind: 'altered', directHa: 0.5 }
    const { result } = run({ ...state.generalInput })
    const general = { input: state.generalInput, result: result!, checks: checkGeneral(GENERAL_STANDARDS.chiba, 'fill', pond, result!.requiredFreeboardM) }
    const f = buildChibaForms({ state, general, outlet: null })
    expect(formNames(f)).toEqual(['様式-1', '様式-2', '様式-4', '様式-5(2)', '様式-8'])
    expect(f.plan1).toEqual({ rate: '1,300' })
    expect(f.form5).toMatchObject({
      a: '3.00', required: '3,900', allowable: '0.075', sedimentWork: '450', sedimentDone: '45', orificeSill: '10.30', hwl: '13.00', volume: '4,050',
      totalWork: '4,500', totalDone: '4,095',
    })
    expect(f.warnings.join()).toContain('その1では計画できません')
    expect(f.missing.map((m) => m.form)).toEqual(['様式-1', '様式-4', '様式-8'])
    expect(parseProject(serializeProject(state)).project!.state).toEqual(state)
  })
})
