import { describe, it, expect } from 'vitest'
import { calcPoolArea, calcPoolVolume, depthForVolume } from '../structure'
import { niceScale, spreadLabels, ticksOf } from '../../pdf/chartLayout'

const pools = [
  { shape: 'trapezoidal' as const, bottomWidthM: 20, poolLengthM: 60, slopeRatio: 1.5 },
  { shape: 'trapezoidal' as const, bottomWidthM: 0, poolLengthM: 40, slopeRatio: 3 },
  { shape: 'trapezoidal' as const, bottomWidthM: 12, poolLengthM: 30, slopeRatio: 0 },
  { shape: 'rectangular' as const, bottomWidthM: 25, poolLengthM: 60, slopeRatio: 1.5 },
]

describe('水位－面積曲線・水位－容量曲線', () => {
  it('水面積は容量の増え方と一致する', () => {
    for (const p of pools) for (const h of [0.5, 2, 4.5]) {
      const d = 1e-4
      const slope = (calcPoolVolume({ ...p, waterDepthM: h + d }) - calcPoolVolume({ ...p, waterDepthM: h - d })) / (2 * d)
      expect(calcPoolArea({ ...p, waterDepthM: h })).toBeCloseTo(slope, 3)
    }
  })

  it('容量から求めた水深は、元の水深に戻る', () => {
    for (const p of pools) for (const h of [0, 0.25, 3, 6]) {
      expect(depthForVolume(p, calcPoolVolume({ ...p, waterDepthM: h }))).toBeCloseTo(h, 8)
    }
  })

  it('池の寸法が未入力なら水深を求めない', () => {
    expect(depthForVolume({ ...pools[0], poolLengthM: 0 }, 100)).toBeNull()
    expect(depthForVolume({ ...pools[3], bottomWidthM: 0 }, 100)).toBeNull()
  })
})

describe('グラフの目盛とラベル', () => {
  it('目盛は 0 から最大値以上まで等間隔', () => {
    for (const v of [0.003, 0.3, 4.5, 173.6, 12710]) {
      const s = niceScale(v), t = ticksOf(s)
      expect(t[0]).toBe(0)
      expect(t.at(-1)!).toBeGreaterThanOrEqual(v - 1e-9)
      expect(t.length).toBeLessThanOrEqual(6)
    }
  })

  it('近いラベルは間隔をあけ、下端からはみ出さない', () => {
    expect(spreadLabels([10, 50], 10, 100)).toEqual([10, 50])
    expect(spreadLabels([52, 50, 95, 96], 10, 100)).toEqual([60, 50, 90, 100])
  })
})
