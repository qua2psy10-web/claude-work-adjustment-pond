import { describe, it, expect } from 'vitest'
import { planArticle10, rainfallHours } from '../article10'
import { calcGeneral, defaultGeneralInput, type GeneralInput } from '../general'
import { calcRainfallIntensity } from '../hydrology'
import { newUpperOrifice } from '../orifice'
import { GENERAL_STANDARDS } from '../../standards/general'
import { prefectureStandards } from '../../standards/ibaraki'
import { defaultState, parseProject, serializeProject } from '../../project'

const { regions } = prefectureStandards.ibaraki.rainfall
const mito = regions.mito
const plan = (capacityM3s: number, planYears = 30) => planArticle10({
  rainfall: mito.detailed!, planYears, capacityM3s, areaHa: 10, preRunoff: 0.6, preTimeMin: 30,
})
const calc = (input: Partial<GeneralInput>, { qc = 0.2, standard = GENERAL_STANDARDS.ibaraki, structure = {} } = {}) => calcGeneral({
  input: { ...defaultGeneralInput(), areas: { developed: 10, impervious: 10 }, article10: true, preConcentrationTimeMin: 30, upperOrifices: [newUpperOrifice()], ...input },
  standard, rainfall: mito.coefficients, detailedRainfall: mito.detailed, returnPeriod: 30, allowableDischargeM3s: qc, concentrationTimeMin: 10,
  structure: { shape: 'trapezoidal', bottomWidthM: 50, poolLengthM: 80, waterDepthM: 3, slopeRatio: 2, stages: [], lining: 'concrete', freeboardM: 0.6, ...structure },
})
const run = (...a: Parameters<typeof calc>) => calc(...a).result!

describe('第10条の条件', () => {
  it('間の確率年の降雨強度式は、設計の手引きの数値表と一致する', () => {
    const table: [string, number, number[]][] = [
      ['mito', 3, [94.46, 41.55, 4.91]], ['mito', 8, [119.59, 55.32, 6.78]], ['mito', 15, [151.24, 62.15, 8.64]], ['mito', 20, [159.92, 67.84, 9.62]],
      ['tateno', 3, [83.15, 38.22, 4.66]], ['tateno', 8, [118.77, 49.49, 6.94]], ['tateno', 15, [140.32, 61.68, 8.95]], ['tateno', 20, [150.14, 66.75, 9.76]],
    ]
    const other = Object.keys(regions).find((k) => k !== 'mito')!
    for (const [region, year, values] of table) {
      const c = regions[region === 'mito' ? 'mito' : other].detailed![year]
      // 数値表は指数を小数第3位に丸めて（2/3 → 0.667）計算されている
      const rounded = { ...c, n: Math.round(c.n * 1000) / 1000 }
      ;[10, 60, 1440].forEach((t, i) => expect(Math.abs(calcRainfallIntensity(t, rounded) - values[i]), `${region} 1/${year} ${t}分`).toBeLessThan(0.011))
    }
  })

  it('共通の確率年では、これまでの式と同じ', () => {
    for (const r of Object.values(regions)) {
      for (const [y, c] of Object.entries(r.detailed!)) if (r.coefficients[+y]) expect(c).toEqual(r.coefficients[+y])
    }
  })

  it('比流量から降雨継続時間を決める（表-5）', () => {
    expect([2, 1.99, 1.5, 1.49, 1, 0.99].map(rainfallHours)).toEqual([24, 48, 48, 72, 72, 96])
  })

  it('流過能力が小さければ 1/3 年、大きければ相当する確率年を安全側にとる', () => {
    const peak = (y: number) => plan(0.2).years.find((x) => x.returnPeriodYears === y)!.peakM3s
    expect(peak(30)).toBeCloseTo((0.6 * calcRainfallIntensity(30, mito.coefficients[30]) * 10) / 360, 9)
    expect(plan(0.2)).toMatchObject({ lowYears: 3, durationHours: 24, planAllowableM3s: peak(30) })
    expect(plan(0.2).middle.map((x) => x.returnPeriodYears)).toEqual([5, 6, 8, 10, 15, 20])
    expect(plan(peak(3)).lowYears).toBe(3)
    expect(plan(peak(3) + 0.001).lowYears).toBe(5)
    expect(plan(peak(8) + 0.001)).toMatchObject({ lowYears: 10, planAllowableM3s: peak(30) })
    const near = peak(20) + 0.001
    expect(plan(near)).toMatchObject({ lowYears: null, planAllowableM3s: near })
    expect(plan(peak(30) + 1)).toMatchObject({ lowYears: null, planAllowableM3s: peak(30) })
  })
})

describe('第10条の貯留追跡計算', () => {
  it('1/3 年は流過能力、1/30 年は開発前のピーク流量まで調節する', () => {
    const r = run({}), e = r.exact!
    expect(e.periods.map((x) => [x.returnPeriodYears, x.allowableM3s, x.ok])).toEqual([[30, r.article10!.planPeakM3s, true], [3, 0.2, true]])
    expect(e.orifices).toHaveLength(2)
    expect(e.upperAuto).toEqual({ sill: true, size: true })
    // 1/3 年の洪水は下段だけで流れ、上段はその水位以上にある（1 cm 単位の切り上げ）
    const [lower, upper] = e.orifices
    expect(upper.sillM).toBeGreaterThanOrEqual(e.periods[1].highWaterDepthM - 1e-9)
    expect(upper.sillM).toBeLessThan(e.periods[1].highWaterDepthM + 0.0101)
    // 下段は最大の寸法（1 mm 大きくすると流過能力を超える）
    const bigger = run({ orificeWidthM: lower.widthM + 0.001, orificeHeightM: lower.heightM + 0.001 }).exact!
    expect(bigger.periods[1].ok).toBe(false)
    // 間の確率年でも開発前のピーク流量以下
    expect(e.middle.map((x) => x.returnPeriodYears)).toEqual([20, 15, 10, 8, 6, 5])
    expect(e.middle.every((x) => x.ok)).toBe(true)
    // 上段も最大の寸法
    const more = run({ upperOrifices: [{ ...newUpperOrifice(), widthM: upper.widthM + 0.001, heightM: upper.heightM + 0.001 }] }).exact!
    expect([...more.periods, ...more.middle].some((x) => !x.ok)).toBe(true)
  })

  it('必要な容量は、第11条の簡便式より小さい', () => {
    expect(run({}).floodStorageM3).toBeLessThan(run({ article10: false }).floodStorageM3)
  })

  it('比流量が小さいときは降雨継続時間を延ばす', () => {
    const e = run({}, { qc: 0.12 }).exact!
    expect(e.durationHours).toBe(72)
    expect(e.rain).toHaveLength(432)
    expect(e.routing.rows.at(-1)!.t).toBe((72 + 24) * 60)
    expect(calc({}, { qc: 0.08 }).result!.warnings.join()).toContain('96時間で計算した')
  })

  it('入力した敷高が 1/3 年の最高水位より低いときは知らせる', () => {
    const auto = run({ upperOrifices: [{ ...newUpperOrifice(), sillM: 0.8 }] }).exact!
    expect(auto.orifices).toHaveLength(1)
    expect(auto.orificeWarnings.join()).toContain('敷高を空欄にすると自動で決まります')
    const e = run({ upperOrifices: [{ ...newUpperOrifice(), sillM: 0.8, widthM: 0.3, heightM: 0.3 }] }).exact!
    expect(e.orificeWarnings.join()).toContain('より低くなっています')
    expect(run({}).exact!.orificeWarnings.join()).not.toContain('より低くなっています')
  })

  it('間の確率年で開発前のピーク流量を超えたら知らせる', () => {
    const r = run({ upperOrifices: [{ ...newUpperOrifice(), sillM: 1, widthM: 3, heightM: 0.3 }] })
    expect(r.exact!.middle.some((x) => !x.ok)).toBe(true)
    expect(r.warnings.join()).toContain('間の確率年（')
  })

  it('円形、1段だけ、流過能力が大きい場合も計算できる', () => {
    const circle = run({ orificeShape: 'circle', upperOrifices: [{ ...newUpperOrifice(), shape: 'circle' }] }).exact!
    expect(circle.orifices.map((o) => o.shape)).toEqual(['circle', 'circle'])
    expect(circle.periods.every((x) => x.ok)).toBe(true)
    const single = run({ upperOrifices: [] })
    expect(single.exact!.orifices).toHaveLength(1)
    expect(single.floodStorageM3).toBeGreaterThan(run({}).floodStorageM3)
    const large = run({}, { qc: 5 })
    expect(large.article10!.lowYears).toBeNull()
    expect(large.exact!.orifices).toHaveLength(1)
    expect(large.exact!.periods).toHaveLength(1)
    expect(large.exact!.periods[0].ok).toBe(true)
  })

  it('必要な入力がないときは、理由を示す', () => {
    expect(calc({}, { qc: 0 }).errors.join()).toContain('流過能力')
    expect(calc({ preConcentrationTimeMin: 0 }).errors.join()).toContain('開発前の到達時間')
  })

  it('以前のファイルは簡便式のまま。千葉県では第10条を使わない', () => {
    const s = JSON.parse(serializeProject(defaultState()))
    const state = s.input
    delete state.generalInput.article10
    delete state.generalInput.preConcentrationTimeMin
    const { project } = parseProject(JSON.stringify(s))
    expect(project!.state.generalInput).toMatchObject({ article10: false, preConcentrationTimeMin: 0 })
    const chiba = { standard: GENERAL_STANDARDS.chiba }
    const r = run({ upperOrifices: [] }, chiba)
    expect(r.article10).toBeNull()
    expect(r.exact).toEqual(run({ upperOrifices: [], article10: false }, chiba).exact)
  })
})
