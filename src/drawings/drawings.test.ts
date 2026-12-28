import { describe, expect, it } from 'vitest'
import { calcGeneral, defaultGeneralInput } from '../calc/general'
import { newUpperOrifice } from '../calc/orifice'
import { calcOutlet, defaultOutletInput } from '../calc/outlet'
import { defaultState } from '../project'
import { GENERAL_STANDARDS } from '../standards/general'
import { prefectureStandards } from '../standards/ibaraki'
import type { AppState } from '../types'
import { projectDrawings } from '.'
import { defaultWorksInput, dischargeWorks, worksDrawings } from './works'
import { ptPerM, scaleToFit, type Drawing } from './sheet'

const textsOf = (d: Drawing | null | undefined) => (d?.shapes ?? []).flatMap((s) => (s.kind === 'text' ? [s.text] : []))
const scaleOf = (d: Drawing) => Number(/1\/(\d+)/.exec(d.scale)![1])

function chiba(edit: (s: AppState) => void = () => {}) {
  const state = defaultState(), standard = GENERAL_STANDARDS.chiba
  Object.assign(state.basic, { prefecture: 'chiba', rainfallRegion: 'chiba', returnPeriodYears: standard.standardReturnPeriod, allowableDischargeM3s: 0.12 })
  state.generalInput = { ...defaultGeneralInput(), areas: { [standard.surfaces[0].key]: 1.5, [standard.surfaces[1].key]: 0.5 } }
  state.hydrologyInput.concentrationTimeMin = 10
  Object.assign(state.structureInput, { bottomWidthM: 20, poolLengthM: 40, waterDepthM: 3, slopeRatio: 2, freeboardM: 0.6 })
  state.outletInput = { ...defaultOutletInput(), slopeInv: 330 }
  edit(state)
  const { result } = calcGeneral({
    input: state.generalInput, standard, rainfall: prefectureStandards.chiba.rainfall.regions.chiba.coefficients,
    returnPeriod: state.basic.returnPeriodYears, allowableDischargeM3s: state.basic.allowableDischargeM3s,
    concentrationTimeMin: 10, structure: state.structureInput,
  })
  const exact = result!.exact!
  const outlet = calcOutlet({
    input: state.outletInput, allowableM3s: state.basic.allowableDischargeM3s, dischargeM3s: exact.routing.maxOutflowM3s,
    controlled: exact.orifices.length > 0, spillwayFlowM3s: result!.spillway?.dischargeM3s ?? null,
  })
  const general = { input: state.generalInput, result: result!, checks: null as never }
  return { exact, outlet, drawings: projectDrawings({ state, forest: null, general, outlet }) }
}

describe('縮尺', () => {
  it('1/100 では 1 m が印刷時に 10 mm になる', () => {
    expect((ptPerM(100) * 25.4) / 72).toBeCloseTo(10, 9)
  })
  it('枠に収まる最大の縮尺を選ぶ', () => {
    expect(scaleToFit([10, 290])).toBe(100)
    expect(scaleToFit([10, 280])).toBe(200)
  })
})

describe('調整池の図面', () => {
  it('平面図の外形が、天端幅と池長の縮尺どおりになる', () => {
    const plan = chiba().drawings.pond!.plan!
    const outline = plan.shapes.find((s) => s.kind === 'path' && s.closed && s.width === 1.2)!
    if (outline.kind !== 'path') throw new Error()
    const [a, b, c] = outline.points, k = ptPerM(scaleOf(plan))
    expect((b[0] - a[0]) / k).toBeCloseTo(40, 6)
    expect((c[1] - b[1]) / k).toBeCloseTo(20 + 2 * 2 * 3.6, 6)
    expect(textsOf(plan)).toEqual(expect.arrayContaining(['L = 40.00 m', "T' = 34.40", 'B = 20.00', '放流施設']))
  })
  it('横断図に主な水位を示す', () => {
    const { drawings, exact } = chiba()
    expect(textsOf(drawings.pond!.cross)).toEqual(expect.arrayContaining([
      '天端 3.60 m', '設計水位 3.00 m', `最高水位 ${exact.highWaterDepthM.toFixed(2)} m`, `設計堆砂面 ${exact.sedimentDepthM.toFixed(2)} m`,
    ]))
  })
  it('不整形な池は模式断面図だけを描き、面積と主な水位を示す', () => {
    const { pond } = chiba((s) => {
      Object.assign(s.structureInput, { shape: 'irregular', stages: [{ elevation: '10', areaM2: 900 }, { elevation: '14', areaM2: 1600 }] })
    }).drawings
    expect([pond!.plan, pond!.long]).toEqual([null, null])
    expect(textsOf(pond!.cross)).toEqual(expect.arrayContaining(['池底の水面積 900 m²', '天端の水面積 1,530 m²', '設計水位 3.00 m']))
    expect(pond!.notes.join()).toContain('模式図')
  })
  it('池の寸法が未入力なら描かない', () => {
    const state = defaultState()
    state.structureInput.poolLengthM = 0
    expect(projectDrawings({ state, forest: null, general: null, outlet: null }).pond).toBeNull()
  })
})

describe('放流施設の図面', () => {
  it('オリフィスの位置と大きさが、計算結果の敷高と寸法に一致する', () => {
    const { drawings, exact } = chiba((s) => {
      s.generalInput.orificeShape = 'circle'
      s.generalInput.upperOrifices = [{ ...newUpperOrifice(), shape: 'circle', diameterM: 0.3, sillM: 1.8, count: 2 }]
    })
    const front = drawings.works!.front!, k = ptPerM(scaleOf(front))
    const circles = front.shapes.flatMap((s) => (s.kind === 'circle' ? [s] : []))
    expect(circles).toHaveLength(3)
    const [low, high] = circles, [o1, o2] = exact.orifices
    expect((2 * low.r) / k).toBeCloseTo(o1.widthM, 6)
    expect((low.y + low.r - (high.y + high.r)) / k).toBeCloseTo(o2.sillM - o1.sillM, 6)
    expect(textsOf(front)).toContain('2段目　φ0.300 m　2 個　敷高 1.80 m')
  })
  it('放流管の口径と勾配を断面図に示し、計算しないときは描かずに注記する', () => {
    const { drawings, outlet } = chiba()
    expect(textsOf(drawings.works!.side)).toContain(`放流管 φ${outlet!.diameterMm} mm　I = 1/330`)
    const none = chiba((s) => { s.outletInput.slopeInv = 0 }).drawings.works!
    expect(textsOf(none.side).some((t) => t.includes('放流管'))).toBe(false)
    expect(none.notes.join()).toContain('放流管は口径を計算していない')
  })
  it('余水吐がある形式だけ、越流部の図を描く', () => {
    expect(chiba().drawings.works!.spillway).toBeNull()
    const { drawings } = chiba((s) => { s.generalInput.pondType = 'concrete'; s.generalInput.spillwayWidthM = 6 })
    expect(textsOf(drawings.works!.spillway)).toContain('越流幅 B = 6.00 m')
  })
  it('洪水調節が不要なら、オリフィスを描かない', () => {
    const { works } = chiba((s) => { s.basic.allowableDischargeM3s = 9 }).drawings
    expect(works!.front).toBeNull()
    expect(works!.notes.join()).toContain('洪水調節が不要')
  })
  it('簡便式では、オリフィスの敷高を設計堆砂面とし、越流堰の寸法を示す', () => {
    const structure = { ...defaultState().structureInput, waterDepthM: 3 }
    const works = dischargeWorks({
      bedM: 0.6, structure, discharge: { type: 'both', orificeDiameterM: 0.3, orificeCount: 1, weirLengthM: 2 },
      exact: null, outlet: null, spillway: null, spillwayWidthM: 0, shaft: false, input: defaultWorksInput(),
    })
    const texts = textsOf(worksDrawings(structure, [], 0.6, works)!.front)
    expect(texts).toContain('オリフィス　φ0.300 m　1 個　敷高 0.60 m')
    expect(texts).toContain('越流堰　Lw = 2.00 m　堰天端 2.70 m')
  })
  it('入力した壁厚・ます・管底高で描き、仮の表示と注記をなくす', () => {
    const { works } = chiba((s) => {
      s.worksInput = { wallM: 0.25, chamberLengthM: 1.5, chamberWidthM: 1.2, orificeGapM: 0, invertSide: 'below', invertM: 0.8 }
    }).drawings
    expect(textsOf(works!.front)).toContain('外幅 1.70 m')
    expect(textsOf(works!.side)).toEqual(expect.arrayContaining(['1.50 m', '壁厚・底版厚 0.25 m', 'ますの位置の管底高 -0.80 m']))
    expect([...textsOf(works!.front), ...textsOf(works!.side), ...works!.notes].join()).not.toContain('仮')
    expect(works!.warnings).toEqual([])
  })
  it('一部だけ入力したときは、残りだけを仮とする', () => {
    const { works } = chiba((s) => { s.worksInput.wallM = 0.25 }).drawings
    const note = works!.notes.find((n) => n.includes('仮の値であり'))!
    expect(note).not.toContain('壁厚')
    expect(note).toContain('ますの内幅')
  })
  it('管頂がオリフィスの敷高より高いときと、ますに収まらないときに知らせる', () => {
    const { works } = chiba((s) => { Object.assign(s.worksInput, { invertSide: 'above', invertM: 0.5, chamberWidthM: 0.1 }) }).drawings
    expect(works!.warnings.join()).toContain('最下段のオリフィスの敷高')
    expect(works!.warnings.join()).toContain('収まらない')
  })
  it('寸法を入力しても計算結果は変わらない', () => {
    const a = chiba(), b = chiba((s) => { Object.assign(s.worksInput, { wallM: 0.5, invertSide: 'above', invertM: 9 }) })
    expect(b.exact).toEqual(a.exact)
    expect(b.outlet).toEqual(a.outlet)
  })
})
