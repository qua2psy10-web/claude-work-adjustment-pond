import { describe, expect, it } from 'vitest'
import { GENERAL_STANDARDS } from '../../standards/general'
import { CHIBA_RAINFALL, IBARAKI_RAINFALL } from '../../standards/rainfall'
import type { DischargeInput, StructureInput } from '../../types'
import { calcDischargeResult } from '../discharge'
import { depthForVolume } from '../structure'
import { calcForest, checkForestRelease, defaultForestInput } from '../forest'
import { calcGeneral, checkGeneralRelease, defaultGeneralInput } from '../general'

const pond = (x: Partial<StructureInput> = {}): StructureInput =>
  ({ shape: 'trapezoidal', bottomWidthM: 25, poolLengthM: 60, waterDepthM: 3, slopeRatio: 1.5, stages: [], lining: 'concrete', freeboardM: 1, ...x })
const orifice = (orificeDiameterM: number, orificeCount = 1): DischargeInput => ({ type: 'orifice', orificeDiameterM, orificeCount, weirLengthM: 1 })
const base = (d: DischargeInput, s: StructureInput, allowableDischargeM3s: number, sedimentM3: number) =>
  calcDischargeResult({ ...d, waterDepthM: s.waterDepthM, sillM: depthForVolume(s, sedimentM3)!, allowableDischargeM3s })

// 千葉 1/30、4 ha、林地 → 裸地、下流の地点なし
const forest = (() => {
  const i = defaultForestInput()
  i.areas.before.forest = i.areas.during.bare = i.areas.after.bare = 4
  return calcForest(i, CHIBA_RAINFALL.regions.chiba.coefficients, 30).result!
})()
const forestCheck = (d: DischargeInput, s = pond()) => checkForestRelease(base(d, s, forest.allowableDischargeM3s, forest.sedimentM3), forest, s, d)

// 水戸 1/30、2 ha、許容放流量 0.2 m³/s（洪水調節容量 995 m³、堆砂量 30 m³）
const small = pond({ bottomWidthM: 20, poolLengthM: 30, waterDepthM: 2 })
const general = (allowableDischargeM3s: number) => calcGeneral({
  input: { ...defaultGeneralInput(), areas: { developed: 2 } }, standard: GENERAL_STANDARDS.ibaraki,
  rainfall: IBARAKI_RAINFALL.regions.mito.coefficients, returnPeriod: 30, allowableDischargeM3s, concentrationTimeMin: 10, structure: small,
}).result!
const generalCheck = (d: DischargeInput, s = small, qa = 0.2) => checkGeneralRelease(base(d, s, qa, general(qa).sedimentM3), general(qa), s, d)

describe('簡便式の最高水位と放流量の判定', () => {
  it('下流の地点がない林地開発でも、小さすぎる孔径は水位超過で NG とする', () => {
    const r = forestCheck(orifice(0.15))
    expect(r.designDepthOk).toBe(true)
    expect(r.release!.checks).toHaveLength(1)
    // 堆砂量 1,600 m³ と簡便式の必要容量がつり合う水位（オリフィスは堆砂面に置く。別途計算した値）
    expect(r.release!.checks[0].levelM).toBeCloseTo(3.80, 2)
    expect(r.isDischargeOk).toBe(false)
  })

  it('防災調整池の簡便式でも、小さすぎる孔径は水位超過で NG とする', () => {
    expect(generalCheck(orifice(0.25)).isDischargeOk).toBe(true)
    const r = generalCheck(orifice(0.1))
    expect(r.designDepthOk).toBe(true)
    expect(r.release!.checks[0].levelOk).toBe(false)
    expect(r.isDischargeOk).toBe(false)
  })

  it('示した範囲の両端では満たし、1mm 外れると満たさない', () => {
    for (const [check, count] of [[forestCheck, 1], [generalCheck, 1], [generalCheck, 2]] as const) {
      const { minOrificeM: min, maxOrificeM: max } = check(orifice(0.2, count)).release!
      const ok = (d: number) => check(orifice(d, count)).isDischargeOk
      expect(min!).toBeLessThan(max!)
      expect([ok(min! - 0.001), ok(min!), ok(max!), ok(max! + 0.001)]).toEqual([false, true, true, false])
    }
  })

  it('許容放流量いっぱいの孔径なら、必要貯留量を満たす池は OK になる', () => {
    // 必要貯留量 1,025 m³ ちょうどの矩形の池
    const s = pond({ shape: 'rectangular', bottomWidthM: 1025 / 60, poolLengthM: 30, waterDepthM: 2 })
    const bed = 30 / (1025 / 2)     // 敷高（設計堆砂面）
    let d = 0.3
    for (let i = 0; i < 50; i++) d = Math.sqrt((4 * 0.2) / (Math.PI * 0.6 * Math.sqrt(2 * 9.81 * (2 - bed - d / 2))))
    const r = generalCheck(orifice(d - 1e-9), s)
    expect(r.release!.checks[0].levelM).toBeCloseTo(2, 2)
    expect(r.isDischargeOk).toBe(true)
  })

  it('小さい池では満たす孔径がない', () => {
    const { minOrificeM: min, maxOrificeM: max } = generalCheck(orifice(0.2), { ...small, bottomWidthM: 8 }).release!
    expect(min!).toBeGreaterThan(max!)
    expect(generalCheck(orifice(0.2), { ...small, bottomWidthM: 0.1, slopeRatio: 0.1, waterDepthM: 0.5 }).release!.minOrificeM).toBeNull()
  })

  it('調節が不要な許容放流量でも、放流施設が小さければ NG とする', () => {
    expect(general(5).floodStorageM3).toBe(0)
    expect(generalCheck(orifice(0.05), small, 5).isDischargeOk).toBe(false)
    expect(generalCheck(orifice(0.6), small, 5).isDischargeOk).toBe(true)
  })

  it('越流堰だけのときも判定する', () => {
    const r = generalCheck({ ...orifice(0.2), type: 'weir', weirLengthM: 1 })
    expect(r.release!.checks[0].levelM).toBeGreaterThan(1.8)
    expect(r.release!.maxOrificeM).toBeNull()
  })

  it('厳密計算法では、貯留追跡計算の判定をそのまま使う', () => {
    const g = calcGeneral({
      input: { ...defaultGeneralInput(), areas: { impervious: 1 } }, standard: GENERAL_STANDARDS.chiba,
      rainfall: CHIBA_RAINFALL.regions.chiba.coefficients, returnPeriod: 50, allowableDischargeM3s: 0.05, concentrationTimeMin: 10, structure: small,
    }).result!
    expect(g.condition).toBeNull()
  })
})
