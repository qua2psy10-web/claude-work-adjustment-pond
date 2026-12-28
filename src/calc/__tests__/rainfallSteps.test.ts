import { describe, it, expect } from 'vitest'
import { calcGeneral, defaultGeneralInput } from '../general'
import { calcPeakFlow, calcRainfallIntensity } from '../hydrology'
import { defaultOnsiteInput } from '../onsite'
import { rainfallSteps, rearConcentratedRain } from '../routing'
import { GENERAL_STANDARDS } from '../../standards/general'
import { CHIBA_RAINFALL } from '../../standards/rainfall'

describe('降雨強度及び流出量の計算表', () => {
  it('調節池容量計算の出力例（小名浜 50年、f = 0.85、A = 10 ha）の表と一致する', () => {
    const coeff = { a: 928, b: 2.079, n: 0.614 }
    const rows = rainfallSteps(rearConcentratedRain(coeff, 10), 10)
    const expected: [number, number, number, number, number][] = [   // k, r(t), k・r(t), rk, Q
      [1, 149.9, 149.907, 149.907, 3.539], [2, 110.9, 221.701, 71.794, 1.695], [3, 91.4, 274.273, 52.572, 1.241],
      [51, 19.3, 985.052, 8.018, 0.189], [100, 13.0, 1296.426, 5.252, 0.124], [144, 10.4, 1501.112, 4.182, 0.099],
    ]
    for (const [k, mean, cumulative, step, q] of expected) {
      const r = rows[k - 1]
      expect(r.k).toBe(k)
      expect(r.t).toBe(k * 10)
      expect(r.meanMmhr).toBeCloseTo(mean, 1)
      expect(Math.abs(r.cumulative - cumulative)).toBeLessThan(0.002)
      expect(Math.abs(r.stepMmhr - step)).toBeLessThan(0.002)
      expect(Math.abs(calcPeakFlow(0.85, r.stepMmhr, 10) - q)).toBeLessThan(0.001)
    }
  })

  it('平均降雨強度は降雨強度式の値に戻り、最も強い降雨が最後に来る', () => {
    const coeff = CHIBA_RAINFALL.regions.katsuura.coefficients[50]
    for (const tc of [5, 10, 30]) {
      const rain = rearConcentratedRain(coeff, tc)
      const rows = rainfallSteps(rain, tc)
      expect(rows).toHaveLength(rain.length)
      for (const r of rows) expect(r.meanMmhr).toBeCloseTo(calcRainfallIntensity(r.t, coeff), 8)
      expect(rows[0].endMin).toBe(1440)
      expect(rows.at(-1)!.endMin).toBe(tc)
    }
  })
  it('表の流出量は、貯留追跡計算に使う流出量と一致する（オンサイト貯留施設の有無、流出係数の上限の有無によらない）', () => {
    const structure = { shape: 'trapezoidal' as const, bottomWidthM: 20, poolLengthM: 60, waterDepthM: 3, slopeRatio: 1.5, stages: [], lining: 'concrete' as const, freeboardM: 1.5 }
    for (const capRunoff of [false, true]) for (const enabled of [false, true]) {
      const r = calcGeneral({
        input: {
          ...defaultGeneralInput(), areas: { impervious: 7, pervious: 1 }, capRunoff,
          onsite: { ...defaultOnsiteInput(), enabled, catchment: { impervious: 2, pervious: 0.2 }, storageAreaM2: 9000 },
        },
        standard: GENERAL_STANDARDS.chiba, rainfall: CHIBA_RAINFALL.regions.chiba.coefficients, returnPeriod: 50,
        allowableDischargeM3s: 0.3, concentrationTimeMin: 10, structure,
      }).result!
      const { rain, flows, onsite } = r.exact!
      expect(onsite !== null).toBe(enabled)
      rain.forEach((x, i) => expect(flows[i]).toBeCloseTo(calcPeakFlow(r.runoff, x, r.basinAreaHa), 9))
    }
  })
})
