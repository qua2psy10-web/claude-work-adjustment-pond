import { describe, it, expect } from 'vitest'
import { calcRainfallIntensity, calcPeakFlow, calcRequiredStorage, calcSimplifiedStorage } from '../hydrology'
import { IBARAKI_RAINFALL } from '../../standards/rainfall'

const MITO = IBARAKI_RAINFALL.regions.mito.coefficients

describe('calcRainfallIntensity', () => {
  it('10年確率・60分の降雨強度を計算する', () => {
    // 水戸 1/10: r = 1765 / (60^(3/4) + 8.22)、公表表の値 59.27 mm/hr
    const result = calcRainfallIntensity(60, MITO[10])
    expect(result).toBeCloseTo(59.27, 1)
  })

  it('降雨継続時間が短いほど強度が大きくなる', () => {
    const r30 = calcRainfallIntensity(30, MITO[10])
    const r60 = calcRainfallIntensity(60, MITO[10])
    expect(r30).toBeGreaterThan(r60)
  })
})

describe('calcPeakFlow', () => {
  it('合理式による流出量を計算する', () => {
    // Q = (1/360) × C × r × A
    // C=0.7, r=140, A=2.0ha → Q = (1/360) × 0.7 × 140 × 2.0 ≈ 0.544 m³/s
    const result = calcPeakFlow(0.7, 140, 2.0)
    expect(result).toBeCloseTo(0.544, 2)
  })
})

describe('calcRequiredStorage', () => {
  it('必要貯留量を計算する（複数継続時間で最大値を返す）', () => {
    // 流域面積2ha、流出係数0.7、10年確率、許容放流量0.1m³/s、到達時間30分
    const result = calcRequiredStorage({
      basinAreaHa: 2.0,
      runoffCoefficient: 0.7,
      allowableDischargeM3s: 0.1,
      concentrationTimeMin: 30,
      rainfall: MITO[10],
    })
    expect(result.requiredStorageM3).toBeGreaterThan(0)
    expect(result.criticalDurationMin).toBeGreaterThan(0)
    expect(result.peakFlowM3s).toBeGreaterThan(result.requiredStorageM3 / 3600) // 粗チェック
  })

  it('許容放流量が流出量以上なら必要貯留量は0になる', () => {
    const result = calcRequiredStorage({
      basinAreaHa: 0.1,
      runoffCoefficient: 0.3,
      allowableDischargeM3s: 10.0, // 十分大きな許容放流量
      concentrationTimeMin: 30,
      rainfall: MITO[5],
    })
    expect(result.requiredStorageM3).toBe(0)
  })
})

describe('calcSimplifiedStorage', () => {
  it('つくば市技術基準の計算例（館野1/5, rc=34.677, f=0.794, A=5.4ha → 1081m³）を再現する', () => {
    const s = calcSimplifiedStorage(IBARAKI_RAINFALL.regions.tateno.coefficients[5], 34.677, 0.794, 5.4)
    expect(Math.abs(s.volumeM3 - 1081)).toBeLessThan(3)
  })
})

describe('calcRequiredStorage（簡便式）', () => {
  const base = { basinAreaHa: 2, runoffCoefficient: 0.65, allowableDischargeM3s: 0.2, concentrationTimeMin: 30, rainfall: MITO[10] }

  it('許容放流量の1/2を差し引いて最大値を求める', () => {
    // t=58分: (0.65×2/360×1765/(58^0.75+8.22) − 0.2/2) × 58 × 60 = 410.6
    const r = calcRequiredStorage(base)
    expect(r.requiredStorageM3).toBe(411)
    expect(r.criticalDurationMin).toBe(58)
  })

  it('到達時間のピーク流量が許容放流量以下なら0とする', () => {
    // 到達時間30分のピーク流量は 0.303 m³/s
    expect(calcRequiredStorage({ ...base, allowableDischargeM3s: 0.31 }).requiredStorageM3).toBe(0)
    expect(calcRequiredStorage({ ...base, allowableDischargeM3s: 0.3 }).requiredStorageM3).toBeGreaterThan(0)
  })
})
