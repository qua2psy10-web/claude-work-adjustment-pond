import { describe, expect, it } from 'vitest'
import { GENERAL_STANDARDS } from '../../standards/general'
import { prefectureStandards } from '../../standards/ibaraki'
import type { StructureInput } from '../../types'
import { calcGeneral, defaultGeneralInput } from '../general'
import { dischargeFn, totalDischarge, type PondOrifice } from '../orifice'
import { largestSize } from '../routing'
import { calcPoolVolume, poolVolumeFn } from '../structure'

// 高速化のための処理が、もとの式や探し方と同じ結果になることを確かめる
describe('高速化した計算', () => {
  it('放流量の関数は、段ごとの式の合計と一致する', () => {
    const o = (stage: number, shape: PondOrifice['shape'], widthM: number, heightM: number, count: number, sillM: number): PondOrifice =>
      ({ stage, shape, widthM, heightM, count, coeff: 0.6, sillM })
    const list = [o(1, 'rect', 0.3, 0.2, 2, 0.4), o(2, 'circle', 0.35, 0.35, 1, 1.1), o(3, 'rect', 1, 0.15, 1, 2), o(4, 'circle', 0, 0, 1, 0.1)]
    for (const orifices of [list, ...list.map((x) => [x]), []]) {
      const f = dischargeFn(orifices)
      for (let h = 0; h < 4; h += 0.013) expect(f(h)).toBeCloseTo(totalDischarge(orifices, h), 12)
    }
  })

  it('容量の関数は calcPoolVolume と一致する', () => {
    const stages = [['5', 300], ['6', 400], ['6', 500], ['8', 900]].map(([e, a]) => ({ elevation: String(e), areaM2: Number(a) }))
    for (const shape of ['rectangular', 'trapezoidal', 'irregular'] as const) {
      const pool = { shape, bottomWidthM: 12, poolLengthM: 30, slopeRatio: 1.8, stages }
      const f = poolVolumeFn(pool)
      for (const h of [0, 0.7, 1, 2.2, 5]) expect(f(h)).toBeCloseTo(calcPoolVolume({ ...pool, waterDepthM: h }), 9)
    }
  })

  it('寸法探しは、見当によらず条件を満たす最大の 1mm を返し、調べる回数が少ない', () => {
    for (const limit of [1, 2, 47, 183, 184, 950, 2998, 2999, 5000]) for (const start of [NaN, 0, 3, 200, 9999]) {
      let count = 0
      const found = largestSize(3000, start, (mm) => { count++; return ((mm / (limit + 0.5)) ** 2.3) })
      expect(found).toBe(Math.min(limit, 2999))
      expect(count).toBeLessThan(23)
    }
    expect(largestSize(3000, 200, () => 2)).toBe(0)
    expect(largestSize(3000, 200, () => 0)).toBe(2999)
  })

  it('余裕高などを変えても追跡計算はやり直さず、池や降雨の条件を変えたらやり直す', () => {
    const structure: StructureInput = {
      shape: 'trapezoidal', bottomWidthM: 20, poolLengthM: 40, waterDepthM: 3, slopeRatio: 2, stages: [], lining: 'concrete', freeboardM: 0.6,
    }
    const { regions } = prefectureStandards.chiba.rainfall
    const run = (s: Partial<StructureInput> = {}, x: { q?: number; tc?: number; region?: string; width?: number; size?: number } = {}) => calcGeneral({
      input: { ...defaultGeneralInput(), areas: { impervious: 1 }, spillwayWidthM: x.width ?? 3, orificeWidthM: x.size ?? 0, orificeHeightM: x.size ?? 0 },
      standard: GENERAL_STANDARDS.chiba, rainfall: regions[x.region ?? 'chiba'].coefficients, returnPeriod: 50,
      allowableDischargeM3s: x.q ?? 0.1, concentrationTimeMin: x.tc ?? 10, structure: { ...structure, ...s },
    }).result!.exact!
    const first = run()
    expect(run({ freeboardM: 1, waterDepthM: 2.5, lining: 'grass' }, { width: 5 })).toBe(first)
    for (const changed of [run({ bottomWidthM: 21 }), run({}, { q: 0.09 }), run({}, { tc: 12 }), run({}, { region: 'katsuura' }), run({}, { size: 0.2 })]) {
      expect(changed.routing).not.toEqual(first.routing)
    }
    expect(run()).toEqual(first)
  })
})
