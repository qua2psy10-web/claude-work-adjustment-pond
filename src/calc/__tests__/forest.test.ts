import { describe, it, expect } from 'vitest'
import { FOREST_STANDARDS } from '../../standards/forest'
import { calcForest, calcForestStorage, defaultForestInput, forestIntensity, forestUnitTime } from '../forest'

// 公表表の降雨強度 [10分, 60分, 360分, 1440分]
const TABLE: Record<string, Record<string, Record<number, number[]>>> = {
  ibaraki: {
    mito: { 5: [106.46, 48.34, 15.63, 5.85], 10: [127.5, 59.27, 19.42, 7.29], 30: [172.55, 74.47, 25.87, 10.68], 50: [188.72, 83.62, 29.45, 12.2], 100: [211.36, 96.93, 34.76, 14.49], 200: [230.09, 109.6, 40.15, 16.85] },
    tateno: { 5: [103.71, 42.45, 14.38, 5.89], 10: [127, 53.52, 18.38, 7.56], 30: [161.46, 74.57, 26.84, 11.2], 50: [178.58, 84.74, 30.97, 12.99], 100: [201.64, 99.16, 37.01, 15.64], 200: [226.22, 115.35, 44.04, 18.75] },
  },
  chiba: {
    abiko: { 5: [102.9, 42.3, 14.3, 5.9], 10: [125.2, 47.4, 16.8, 7.4], 30: [145.8, 58, 21, 9.3], 50: [154.7, 63, 23, 10.2], 100: [166.1, 69.9, 25.9, 11.6], 200: [191.9, 72.1, 28.5, 14.1] },
    yokotone: { 5: [89.6, 43.4, 16.1, 6.8], 10: [106.8, 56.5, 20.2, 7.8], 30: [147.7, 79.4, 27, 9.8], 50: [174.7, 91.2, 30.4, 10.9], 100: [219.8, 109.5, 35.3, 12.6], 200: [278.3, 131, 40.7, 14.3] },
    choshi: { 5: [107.7, 49.7, 17.9, 7.5], 10: [128, 59.4, 21.4, 9], 30: [164.5, 75.9, 27.3, 11.4], 50: [185, 84.3, 30.1, 12.5], 100: [213, 95.8, 34, 14.1], 200: [232.6, 114.4, 38.8, 14.7] },
    matsudo: { 5: [80.1, 41.8, 16.2, 6.9], 10: [92.6, 50, 19.8, 8.6], 30: [112.1, 63.3, 26, 11.4], 50: [122.5, 70, 29, 12.7], 100: [138.6, 79.9, 33.3, 14.7], 200: [159.2, 91.2, 37.9, 16.6] },
    chiba: { 5: [94.2, 45.6, 15.3, 5.8], 10: [108.5, 53.7, 18.3, 7], 30: [130.1, 66.8, 23.3, 8.9], 50: [139.2, 72.9, 25.8, 9.9], 100: [161.9, 78.1, 28.8, 12.1], 200: [175.9, 87, 32.6, 13.8] },
    katsuura: { 5: [118.5, 67.2, 23.9, 8.8], 10: [136.6, 78.8, 28.4, 10.5], 30: [162.2, 96, 35.4, 13.2], 50: [173.6, 103.7, 38.6, 14.4], 100: [189.3, 114.3, 42.9, 16.1], 200: [204.7, 124.7, 47.3, 17.8] },
    tateyama: { 5: [104.9, 51.1, 19, 8], 10: [115.9, 59.4, 22.8, 9.7], 30: [125, 75.8, 30.2, 12.1], 50: [131.9, 82.4, 33.8, 13.7], 100: [141.6, 91.7, 39, 16.1], 200: [148.5, 103.4, 45.4, 18.2] },
  },
}

describe('降雨強度式の係数が公表表の数値と一致する', () => {
  for (const [pref, std] of Object.entries(FOREST_STANDARDS)) {
    for (const [region, { rainfall }] of Object.entries(std.regions)) {
      it(`${pref}/${region}`, () => {
        for (const [year, coeff] of Object.entries(rainfall)) {
          const expected = TABLE[pref][region][Number(year)]
          ;[10, 60, 360, 1440].forEach((t, i) => {
            // 係数の丸めによる差を見込み 0.5% または 0.1mm/hr まで許容
            const tol = Math.max(0.1, expected[i] * 0.005)
            const diff = Math.abs(forestIntensity(t, coeff) - expected[i])
            expect(diff, `${year}年 ${t}分`).toBeLessThanOrEqual(tol)
          })
        }
      })
    }
  }
})

describe('calcForestStorage', () => {
  it('つくば市技術基準の計算例（館野1/5, rc=34.677, f=0.794, A=5.4ha → 1081m³）を再現する', () => {
    const s = calcForestStorage(FOREST_STANDARDS.ibaraki.regions.tateno.rainfall[5], 34.677, 0.794, 5.4)
    expect(Math.abs(s.volumeM3 - 1081)).toBeLessThan(3)
  })
})

describe('calcForest', () => {
  const base = () => {
    const i = defaultForestInput('ibaraki')
    i.areas.before.forest = 4
    i.areas.during.bare = 4
    i.areas.after.forest = 1
    i.areas.after.impervious = 3
    return i
  }

  it('開発前ピーク流量を許容放流量とし、開発中・後の大きい係数で設計する', () => {
    const { result: r } = calcForest(base(), 'ibaraki', 30)
    expect(r!.runoff).toEqual({ before: 0.5, during: 1, after: 0.9 })
    expect(r!.designRunoff).toBe(1)
    expect(r!.allowableDischargeM3s).toBeCloseTo((0.5 * 172.6 * 4) / 360, 2)
    expect(r!.sedimentM3).toBe(1600)
    expect(r!.requiredStorageM3).toBe(r!.floodStorageM3 + 1600)
  })

  it('下流の流下能力と協議値のうち小さい値を採る', () => {
    const i = base()
    Object.assign(i, { downstreamCapacityM3s: 5, downstreamAreaHa: 40, downstreamRunoffC: 0.5 })
    expect(calcForest(i, 'ibaraki', 30).result!.allowableDischargeM3s).toBeCloseTo(0.5, 6)
    i.agreedDischargeM3s = 0.3
    const r = calcForest(i, 'ibaraki', 30).result!
    expect(r.allowableDischargeM3s).toBe(0.3)
    expect(r.allowableBasis).toBe('管理者との協議値')
  })

  it('協議値が開発前ピーク流量を超えても開発前ピーク流量を上限とする', () => {
    const i = { ...base(), agreedDischargeM3s: 99 }
    expect(calcForest(i, 'ibaraki', 30).result!.allowableBasis).toBe('開発前ピーク流量')
  })

  it('余水吐は200年確率の1.2倍、フィルダムはその1.2倍', () => {
    const con = calcForest({ ...base(), damType: 'concrete' }, 'ibaraki', 30).result!.spillway!
    const fill = calcForest({ ...base(), damType: 'fill' }, 'ibaraki', 30).result!.spillway!
    expect(con.dischargeM3s).toBeCloseTo((1.2 * 1 * 230.2 * 4) / 360, 2)
    expect(fill.dischargeM3s / con.dischargeM3s).toBeCloseTo(1.2, 6)
    expect(calcForest(base(), 'ibaraki', 30).result!.spillway).toBeNull()
  })

  it('面積不一致・下流条件の入力漏れ・基準表にない係数はエラーにする', () => {
    const i = base()
    i.areas.after.forest = 2
    expect(calcForest(i, 'ibaraki', 30).result).toBeNull()
    expect(calcForest({ ...base(), downstreamCapacityM3s: 1 }, 'ibaraki', 30).errors).toHaveLength(1)
    const k = base()
    k.areas.before = { ...k.areas.before, forest: 0, crop: 4 }
    k.coefficients.before.crop = 0
    expect(calcForest(k, 'ibaraki', 30).errors).toHaveLength(1)
  })

  it('流量が増えない場合は洪水調節容量を0とする', () => {
    const i = base()
    i.areas.during = { ...i.areas.before }
    i.areas.after = { ...i.areas.before }
    i.coefficients.during = { ...i.coefficients.before }
    i.coefficients.after = { ...i.coefficients.before }
    expect(calcForest(i, 'ibaraki', 30).result!.floodStorageM3).toBe(0)
  })
})

it('流域面積から単位時間を決める', () => {
  expect([50, 50.1, 100, 500, 501].map(forestUnitTime)).toEqual([10, 20, 20, 30, null])
})
