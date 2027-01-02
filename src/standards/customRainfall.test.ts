import { describe, expect, it } from 'vitest'
import { calcForest, defaultForestInput } from '../calc/forest'
import { calcRequiredStorage } from '../calc/hydrology'
import { FOREST_STANDARDS } from './forest'
import {
  availablePeriods, customRainfallWarnings, customRowError, effectiveRegion, formulaText, planPeriods, type CustomRainfallRow,
} from './customRainfall'

const row = (returnPeriodYears: number, a: number, n: number, b: number): CustomRainfallRow => ({ returnPeriodYears, a, n, b })
const basic = (rows: CustomRainfallRow[], prefecture = 'tochigi', rainfallRegion = 'shioya', regionKey = `${prefecture}/${rainfallRegion}`) =>
  ({ basis: 'forest' as const, prefecture, rainfallRegion, customRainfall: { regionKey, source: '', rows } })

describe('手入力の降雨強度式', () => {
  it('県の式に重ね、同じ確率年では手入力を優先する', () => {
    const r = effectiveRegion(basic([row(30, 8000, 1, 40), row(50, 9000, 1, 40)]))!
    expect(r.coefficients[10]).toEqual({ a: 5700, n: 1, b: 35 })
    expect(r.coefficients[30]).toEqual({ a: 8000, n: 1, b: 40 })
    expect(r.customYears).toEqual([30, 50])
    const mito = effectiveRegion(basic([row(20, 1300, 2 / 3, 3.3)], 'ibaraki', 'mito'))!
    expect(mito.detailed![20].a).toBe(1300)
  })

  it('別の地域で入力した式と、誤りのある行は使わない', () => {
    expect(effectiveRegion(basic([row(50, 9000, 1, 40)], 'tochigi', 'shioya', 'tochigi/yaita'))!.customYears).toEqual([])
    expect(effectiveRegion(basic([row(50, 9000, 0, 40), row(100, 11000, 1, 40), row(100, 1, 1, 1)]))!.coefficients[100].a).toBe(11000)
  })

  it.each([
    [row(0, 1, 1, 1), '確率年'], [row(50, 0, 0, 1), 'a・n'], [row(2.5, 1, 1, 1), '整数'], [row(50, 100, 1.2, 1), 'n は 1 以下'],
    [row(50, 100, 0.5, -1), '小さすぎ'], [row(50, 100, 1, -0.1), '小さすぎ'],
  ])('%o は使えない', (r, text) => expect(customRowError([r], 0)).toMatch(text))

  it('b が負の式、b がない式を使える', () => {
    expect(customRowError([row(200, 530, 0.5, -0.4), row(50, 900, 0.6, 0)], 0)).toBeNull()
    expect(customRowError([row(50, 900, 0.6, 0)], 0)).toBeNull()
    expect(formulaText({ a: 530, n: 0.5, b: -0.4 })).toBe('530 / ( t^0.5 - 0.4 )')
  })

  it('50年の式を入力すると計画確率年に選べ、200年の式は余水吐だけに使う', () => {
    expect(planPeriods(basic([]))).toEqual([30])
    expect(planPeriods(basic([row(50, 9000, 1, 40), row(200, 14000, 1, 40)]))).toEqual([30, 50])
    expect(availablePeriods(basic([row(200, 14000, 1, 40)]))).toEqual([10, 30, 100])
  })

  it('長い確率年の雨が弱い組み合わせを知らせる', () => {
    const warn = (rows: CustomRainfallRow[]) => customRainfallWarnings(effectiveRegion(basic(rows))!)
    expect(warn([row(50, 9000, 1, 40), row(100, 11000, 1, 40)])).toEqual([])
    expect(warn([row(50, 900, 1, 40)])[0]).toMatch('1/50 年の雨が 1/30 年より弱く')
  })

  it('栃木県の余水吐は、200年の式があれば200年、なければ100年とし、注意も切り替える', () => {
    const input = { ...defaultForestInput(), damType: 'concrete' as const }
    input.areas.before.forest = input.areas.during.bare = input.areas.after.bare = 4
    const calc = (rows: CustomRainfallRow[]) => calcForest(input, effectiveRegion(basic(rows))!.coefficients, 30, FOREST_STANDARDS.tochigi.rules)
    expect(calc([]).errors[0]).toMatch('手入力')
    const r100 = calc([row(100, 11000, 1, 40)]).result!
    expect(r100.spillway!.dischargeM3s).toBeCloseTo((1.2 * 220 * 4) / 360, 9)
    expect(r100.warnings.join()).toMatch('県が認める場合')
    const r200 = calc([row(100, 11000, 1, 40), row(200, 13000, 1, 40)]).result!
    expect(r200.spillway!.returnPeriod).toBe(200)
    expect(r200.warnings.join()).not.toMatch('県が認める場合')
  })

  it('県と同じ式を手入力すると、同じ結果になる', () => {
    const run = (rows: CustomRainfallRow[]) => calcRequiredStorage({
      basinAreaHa: 3, runoffCoefficient: 0.9, allowableDischargeM3s: 0.1, concentrationTimeMin: 10,
      rainfall: effectiveRegion(basic(rows, 'chiba', 'abiko'))!.coefficients[30],
    })
    expect(run([row(30, 741, 0.6, 1.1)])).toEqual(run([]))
  })

  it('余水吐に使わない150年の式では、100年の表の注意を残す', () => {
    const notes = (rows: CustomRainfallRow[]) => effectiveRegion(basic(rows, 'tochigi', 'kamikawachi'))!.notes
    expect(notes([])).toHaveLength(1)
    expect(notes([row(150, 12000, 1, 40)])).toHaveLength(1)
    expect(notes([row(100, 12000, 1, 40)])).toEqual([])
    expect(notes([row(200, 12000, 1, 40)])).toEqual([])
  })
})
