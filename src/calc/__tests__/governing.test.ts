import { describe, expect, it } from 'vitest'
import { calcGeneral, storageOf, type GeneralInput } from '../general'
import { GENERAL_STANDARDS } from '../../standards/general'
import { effectiveRegion, type CustomRainfallRow } from '../../standards/customRainfall'
import { defaultState } from '../../project'

const run = (rows: CustomRainfallRow[], extraPeriods: GeneralInput['extraPeriods']) => {
  const s = defaultState(), standard = GENERAL_STANDARDS.chiba
  const b = { ...s.basic, prefecture: 'chiba', rainfallRegion: 'abiko', customRainfall: { regionKey: 'chiba/abiko', source: '', rows } }
  const region = effectiveRegion(b)!
  return calcGeneral({
    input: { ...s.generalInput, areas: { impervious: 5, pervious: 2 }, extraPeriods }, standard, rainfall: region.coefficients,
    returnPeriod: 50, allowableDischargeM3s: 0.2, concentrationTimeMin: 10,
    structure: { ...s.structureInput, shape: 'rectangular', bottomWidthM: 40, poolLengthM: 70, waterDepthM: 4 },
  }).result!
}

describe('貯留量が最も大きい確率年', () => {
  const extra = [{ returnPeriodYears: 7, allowableM3s: 0.2 }]

  it('短い確率年の貯留量のほうが大きければ、その値を洪水調節容量とする', () => {
    const r = run([{ returnPeriodYears: 7, a: 2600, n: 2 / 3, b: 4.2 }], extra), exact = r.exact!
    expect(exact.governing.returnPeriodYears).toBe(7)
    expect(r.floodStorageM3).toBe(storageOf(exact.periods[1].routing))
    expect(r.floodStorageM3).toBeGreaterThan(storageOf(exact.routing))
    expect(r.warnings.join()).toMatch('1/7 年確率の値で決めています')
  })

  it('通常は計画確率年の値とする', () => {
    const r = run([{ returnPeriodYears: 7, a: 500, n: 2 / 3, b: 4.2 }], extra)
    expect(r.exact!.governing).toBe(r.exact!.periods[0])
    expect(r.floodStorageM3).toBe(storageOf(r.exact!.routing))
  })

  it('式のない確率年は、その理由を知らせる', () => {
    expect(run([], extra).warnings.join()).toMatch('1/7 年確率の降雨強度式がない')
  })
})
