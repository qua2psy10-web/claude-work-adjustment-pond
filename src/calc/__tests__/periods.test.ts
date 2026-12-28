import { describe, it, expect } from 'vitest'
import { calcGeneral, defaultGeneralInput, type GeneralInput } from '../general'
import { exactDischargeResult } from '../discharge'
import { defaultGravelInput } from '../gravel'
import { defaultOnsiteInput } from '../onsite'
import { newUpperOrifice } from '../orifice'
import { GENERAL_STANDARDS } from '../../standards/general'
import { prefectureStandards } from '../../standards/ibaraki'

const { regions } = prefectureStandards.chiba.rainfall
const run = (input: Partial<GeneralInput>, { qa = 0.05, returnPeriod = 50, region = 'chiba' } = {}) => calcGeneral({
  input: { ...defaultGeneralInput(), areas: { impervious: 1, pervious: 1 }, ...input }, standard: GENERAL_STANDARDS.chiba,
  rainfall: regions[region].coefficients, returnPeriod, allowableDischargeM3s: qa, concentrationTimeMin: 10,
  structure: { shape: 'trapezoidal', bottomWidthM: 20, poolLengthM: 60, waterDepthM: 3, slopeRatio: 1.5, stages: [], lining: 'concrete', freeboardM: 0.3 },
}).result!
const at = (returnPeriodYears: number, allowableM3s: number) => ({ returnPeriodYears, allowableM3s })
const square = (m: number) => ({ orificeWidthM: m, orificeHeightM: m })

describe('確率年ごとの許容放流量', () => {
  it('追加がなければ、計画確率年だけで判定する', () => {
    const { exact } = run({})
    expect(exact!.periods).toHaveLength(1)
    expect(exact!.periods[0]).toMatchObject({ returnPeriodYears: 50, allowableM3s: 0.05, ok: true, routing: exact!.routing })
  })

  it('各確率年の結果は、その確率年を単独で計算した値と一致する', () => {
    const size = square(0.15)
    const { periods } = run({ ...size, extraPeriods: [at(10, 0.03), at(30, 0.04)] }).exact!
    expect(periods.map((x) => x.returnPeriodYears)).toEqual([50, 30, 10])
    for (const x of periods) {
      const alone = run(size, { returnPeriod: x.returnPeriodYears, qa: x.allowableM3s }).exact!
      expect(x.routing).toEqual(alone.routing)
      expect(x.peakInflowM3s).toBe(alone.peakInflowM3s)
      expect(x.highWaterDepthM).toBe(alone.highWaterDepthM)
      expect(x.ok).toBe(alone.periods[0].ok)
    }
  })

  it('自動設定は、すべての確率年を満たす最大の寸法にする', () => {
    const extraPeriods = [at(10, 0.03)]
    const base = run({}), both = run({ extraPeriods })
    const d = both.exact!.orifices[0].widthM
    expect(both.exact!.periods.every((x) => x.ok)).toBe(true)
    expect(d).toBeLessThan(base.exact!.orifices[0].widthM)
    expect(both.floodStorageM3).toBeGreaterThan(base.floodStorageM3)
    expect(run({ ...square(d + 0.001), extraPeriods }).exact!.periods.map((x) => x.ok)).toEqual([true, false])
    // 短い確率年の許容放流量に余裕があれば、計画確率年だけの場合と同じ寸法になる
    const loose = run({ extraPeriods: [at(10, 0.05)] })
    expect(loose.exact!.orifices).toEqual(base.exact!.orifices)
    expect(loose.floodStorageM3).toBe(base.floodStorageM3)
  })

  it('短い確率年の最高水位より上に2段目を設けると、短い確率年を守ったまま必要な容量が減る', () => {
    const extraPeriods = [at(10, 0.03)]
    const one = run({ extraPeriods })
    const sillM = Math.ceil(one.exact!.periods[1].highWaterDepthM * 100) / 100
    const two = run({ extraPeriods, upperOrifices: [{ ...newUpperOrifice(), sillM, widthM: 0.08, heightM: 0.08 }] })
    expect(two.exact!.periods.every((x) => x.ok)).toBe(true)
    expect(two.exact!.orifices[0].widthM).toBeCloseTo(one.exact!.orifices[0].widthM, 3)
    expect(two.floodStorageM3).toBeLessThan(one.floodStorageM3)
  })

  it('短い確率年だけが超過しても NG とし、その確率年を知らせる', () => {
    const r = run({ ...square(0.13), extraPeriods: [at(10, 0.02)] }, { qa: 0.1 })
    expect(r.exact!.periods.map((x) => x.ok)).toEqual([true, false])
    expect(exactDischargeResult(r.exact!).isDischargeOk).toBe(false)
    expect(r.warnings.join()).toContain('1/10 年確率の最大放流量')
    expect(r.warnings.join()).not.toContain('最大放流量が許容放流量を超えています')
  })

  it('計画確率年では調節が不要でも、短い確率年で必要ならオリフィスを設ける', () => {
    const r = run({ extraPeriods: [at(10, 0.1)] }, { qa: 5 })
    expect(r.exact!.orifices).toHaveLength(1)
    expect(r.exact!.periods.every((x) => x.ok)).toBe(true)
    expect(r.floodStorageM3).toBeGreaterThan(0)
    expect(run({ extraPeriods: [at(10, 5)] }, { qa: 5 }).exact!.orifices).toEqual([])
  })

  it('未入力・重複・計画確率年以上の行は判定に含めず、理由を知らせる', () => {
    const r = run({ extraPeriods: [at(30, 0), at(10, 0.04), at(10, 0.001)] })
    expect(r.exact!.periods.map((x) => [x.returnPeriodYears, x.allowableM3s])).toEqual([[50, 0.05], [10, 0.04]])
    expect(r.warnings.join()).toContain('1/30 年確率の許容放流量が未入力')
    expect(r.warnings.join()).toContain('1/10 年確率が重複')
    const same = run({ extraPeriods: [at(30, 0.001)] }, { returnPeriod: 30 })
    expect(same.exact!.periods).toHaveLength(1)
    expect(same.warnings.join()).toContain('1/30 年確率は計画確率年（1/30 年）より短くない')
    expect(run({ storageMethod: 'simplified', extraPeriods: [at(10, 0.03)] }).warnings.join()).toContain('簡便式では確率年ごとの許容放流量を判定しません')
  })

  it('オンサイト貯留・砕石空隙貯留のオリフィスは、計画降雨で決めた寸法のまま短い確率年を計算する', () => {
    const onsite = { ...defaultOnsiteInput(), enabled: true, catchment: { impervious: 0.4 }, storageAreaM2: 3000 }
    const gravel = { ...defaultGravelInput(), enabled: true, catchment: { impervious: 0.3 }, planAreaM2: 800, permeabilityMh: 0.05, hasOrifice: true }
    const auto = run({ ...square(0.15), onsite, gravel, extraPeriods: [at(10, 0.04)] }).exact!
    const alone = run({
      ...square(0.15), onsite: { ...onsite, orificeM: auto.onsite!.design.orifice.widthM },
      gravel: { ...gravel, orificeM: auto.gravel!.design.orifice!.widthM },
    }, { returnPeriod: 10, qa: 0.04 }).exact!
    expect(auto.periods[1].routing).toEqual(alone.routing)
    expect(auto.periods[1].peakInflowM3s).toBeLessThan(auto.peakInflowM3s)
  })

  it('どの地域でも、確率年が長いほど放流量と貯留量が大きい（必要な容量は計画確率年で決まる）', () => {
    for (const region of Object.keys(regions)) {
      const { periods } = run({ ...square(0.15), extraPeriods: [at(50, 1), at(30, 1), at(10, 1)] }, { returnPeriod: 100, region, qa: 0.05 }).exact!
      const five = run(square(0.15), { returnPeriod: 5, region }).exact!
      const all = [...periods, five.periods[0]].map((x) => [x.routing.maxOutflowM3s, x.routing.maxVolumeM3])
      expect(all).toHaveLength(5)
      for (let i = 1; i < all.length; i++) {
        expect(all[i][0]).toBeLessThan(all[i - 1][0])
        expect(all[i][1]).toBeLessThan(all[i - 1][1])
      }
    }
  })
})
