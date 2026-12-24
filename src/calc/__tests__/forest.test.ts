import { describe, it, expect } from 'vitest'
import { IBARAKI_RAINFALL } from '../../standards/rainfall'
import { calcForest, calcForestStorage, defaultForestInput, forestUnitTime } from '../forest'

const MITO = IBARAKI_RAINFALL.regions.mito.coefficients

describe('calcForestStorage', () => {
  it('つくば市技術基準の計算例（館野1/5, rc=34.677, f=0.794, A=5.4ha → 1081m³）を再現する', () => {
    const s = calcForestStorage(IBARAKI_RAINFALL.regions.tateno.coefficients[5], 34.677, 0.794, 5.4)
    expect(Math.abs(s.volumeM3 - 1081)).toBeLessThan(3)
  })
})

describe('calcForest', () => {
  const base = () => {
    const i = defaultForestInput()
    i.areas.before.forest = 4
    i.areas.during.bare = 4
    i.areas.after.forest = 1
    i.areas.after.impervious = 3
    return i
  }

  it('開発前ピーク流量を許容放流量とし、開発中・後の大きい係数で設計する', () => {
    const { result: r } = calcForest(base(), MITO, 30)
    expect(r!.runoff).toEqual({ before: 0.5, during: 1, after: 0.9 })
    expect(r!.designRunoff).toBe(1)
    expect(r!.allowableDischargeM3s).toBeCloseTo((0.5 * 172.6 * 4) / 360, 2)
    expect(r!.sedimentM3).toBe(1600)
    expect(r!.requiredStorageM3).toBe(r!.floodStorageM3 + 1600)
  })

  it('下流の流下能力と協議値のうち小さい値を採る', () => {
    const i = base()
    Object.assign(i, { downstreamCapacityM3s: 5, downstreamAreaHa: 40, downstreamRunoffC: 0.5 })
    expect(calcForest(i, MITO, 30).result!.allowableDischargeM3s).toBeCloseTo(0.5, 6)
    i.agreedDischargeM3s = 0.3
    const r = calcForest(i, MITO, 30).result!
    expect(r.allowableDischargeM3s).toBe(0.3)
    expect(r.allowableBasis).toBe('管理者との協議値')
  })

  it('協議値が開発前ピーク流量を超えても開発前ピーク流量を上限とする', () => {
    const i = { ...base(), agreedDischargeM3s: 99 }
    expect(calcForest(i, MITO, 30).result!.allowableBasis).toBe('開発前ピーク流量')
  })

  it('余水吐は200年確率の1.2倍、フィルダムはその1.2倍', () => {
    const con = calcForest({ ...base(), damType: 'concrete' }, MITO, 30).result!.spillway!
    const fill = calcForest({ ...base(), damType: 'fill' }, MITO, 30).result!.spillway!
    expect(con.dischargeM3s).toBeCloseTo((1.2 * 1 * 230.2 * 4) / 360, 2)
    expect(fill.dischargeM3s / con.dischargeM3s).toBeCloseTo(1.2, 6)
    expect(calcForest(base(), MITO, 30).result!.spillway).toBeNull()
  })

  it('面積不一致・下流条件の入力漏れ・基準表にない係数はエラーにする', () => {
    const i = base()
    i.areas.after.forest = 2
    expect(calcForest(i, MITO, 30).result).toBeNull()
    expect(calcForest({ ...base(), downstreamCapacityM3s: 1 }, MITO, 30).errors).toHaveLength(1)
    const k = base()
    k.areas.before = { ...k.areas.before, forest: 0, crop: 4 }
    k.coefficients.before.crop = 0
    expect(calcForest(k, MITO, 30).errors).toHaveLength(1)
  })

  it('流量が増えない場合は洪水調節容量を0とする', () => {
    const i = base()
    i.areas.during = { ...i.areas.before }
    i.areas.after = { ...i.areas.before }
    i.coefficients.during = { ...i.coefficients.before }
    i.coefficients.after = { ...i.coefficients.before }
    expect(calcForest(i, MITO, 30).result!.floodStorageM3).toBe(0)
  })
})

it('流域面積から単位時間を決める', () => {
  expect([50, 50.1, 100, 500, 501].map(forestUnitTime)).toEqual([10, 20, 20, 30, null])
})
