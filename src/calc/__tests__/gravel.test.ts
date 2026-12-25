import { describe, it, expect } from 'vitest'
import { calcGravel, defaultGravelInput, gravelMissing, type GravelInput } from '../gravel'
import { calcPeakFlow } from '../hydrology'
import { hydrograph, rearConcentratedRain, routeInfiltrationStorage } from '../routing'
import { CHIBA_RAINFALL } from '../../standards/rainfall'

const rain = rearConcentratedRain(CHIBA_RAINFALL.regions.chiba.coefficients[50], 10)
const flows = (areaHa: number, runoff: number, lossM3s = 0) =>
  rain.map((r) => Math.max(0, calcPeakFlow(runoff, r, areaHa) - lossM3s))
const linear = (a: number, b: number, hMax: number) => (h: number) => a + ((b - a) * h) / hMax

describe('貯留浸透モデル（手引の解説 計算例-2、表-20～22）', () => {
  it('住宅地の浸透貯留槽: 流入 0.4127、浸透 0.0829 m³/s、781 m³、湛水深 1.721 m、流出なし', () => {
    const inflow = hydrograph(flows(1.302, 0.84, 84 * 0.00012), 10)
    const { routing: r, maxInfiltrationM3s } = routeInfiltrationStorage({
      rain, tc: 10, inflow, capacityM3: 907.2, depthAt: (v) => v / 453.6, infiltrationAt: linear(0.0228, 0.0927, 2),
    })
    expect(Math.max(...inflow)).toBeCloseTo(0.4127, 2)
    expect(Math.abs(r.maxVolumeM3 / 781 - 1)).toBeLessThan(0.01)
    expect(Math.abs(r.maxDepthM - 1.721)).toBeLessThan(0.02)
    expect(maxInfiltrationM3s).toBeCloseTo(0.0829, 3)
    expect(r.maxOverflowM3s).toBe(0)
  })

  it('地下調整池: 流入 0.1411 m³/s、409 m³、湛水深 1.819 m、流出なし', () => {
    const park = flows(0.086, 0.68, 0.0099), road = flows(0.332, 1)
    const inflow = hydrograph(park.map((q, i) => q + road[i]), 10)
    const { routing: r } = routeInfiltrationStorage({
      rain, tc: 10, inflow, capacityM3: 450, depthAt: (v) => v / 225, infiltrationAt: linear(0.00579, 0.00592, 2),
    })
    expect(Math.max(...inflow)).toBeCloseTo(0.1411, 2)
    expect(Math.abs(r.maxVolumeM3 / 409 - 1)).toBeLessThan(0.01)
    expect(Math.abs(r.maxDepthM - 1.819)).toBeLessThan(0.02)
    expect(r.maxOverflowM3s).toBe(0)
  })
})

const inflow = hydrograph(flows(1, 1), 10)
const run = (o: Partial<GravelInput> = {}) => calcGravel({
  input: { ...defaultGravelInput(), enabled: true, planAreaM2: 1000, permeabilityMh: 0.1, ...o },
  areaHa: 1, runoff: 1, rain, tc: 10, inflow, specificDischarge: 0.025,
})
const volumeOf = (q: number[]) => q.reduce((s, x) => s + x * 60, 0)

describe('砕石空隙貯留浸透施設', () => {
  it('表3-7: 砕石 1.0 m・敷砂 0.1 m、k0 = 0.1 m/h で比浸透量 1.302 m²、単位設計浸透量 0.105 m³/h/m²', () => {
    const r = run()
    expect(r.headM).toBeCloseTo(1.1, 6)
    expect(r.specificM2).toBeCloseTo(1.302, 3)
    expect(r.factor).toBeCloseTo(0.81, 6)
    expect(r.unitM3h).toBeCloseTo(0.105, 3)
  })

  it('貯留量は空隙率 40% を 1.2 で除した値とし、敷砂は含めない', () => {
    expect(run().capacityM3).toBeCloseTo((1000 * 1 * 0.4) / 1.2, 6)
    expect(run({ sandM: 0.5 }).capacityM3).toBeCloseTo(run().capacityM3, 6)
  })

  it('オリフィスなし: 満杯まで流出せず、満杯後は流入量から設計浸透量を引いた値になる', () => {
    const r = run()
    expect(r.isFull).toBe(true)
    expect(r.routing.maxVolumeM3).toBeCloseTo(r.capacityM3, 6)
    const { rows } = r.routing
    const before = rows.filter((x) => x.volumeM3 < r.capacityM3 && x.t < 1000)
    expect(before.every((x) => x.outflowM3s === 0)).toBe(true)
    expect(r.peakOutflowM3s).toBeCloseTo(r.peakInflowM3s - r.designM3h / 3600, 6)
  })

  it('オリフィスなし: 流入量 = 浸透量 + 流出量（終わりには空になる）', () => {
    const r = run()
    const seep = r.infiltrationRows.reduce((s, q) => s + q * 600, 0)
    expect((seep + volumeOf(r.routing.outflow)) / volumeOf(inflow)).toBeCloseTo(1, 2)
    expect(r.drainMin).not.toBeNull()
  })

  it('十分に大きければ流出しない', () => {
    const r = run({ planAreaM2: 6000 })
    expect(r.isFull).toBe(false)
    expect(r.peakOutflowM3s).toBe(0)
  })

  it('オリフィスあり: 許容放流量以下に絞り、浸透量を差し引いた流入量と、流出量・残った貯留量がつり合う', () => {
    const r = run({ planAreaM2: 5000, hasOrifice: true })
    expect(r.allowableM3s).toBeCloseTo(0.025, 6)
    expect(r.routing.maxOutflowM3s).toBeLessThanOrEqual(0.025)
    expect(r.isFull).toBe(false)
    const net = inflow.map((q) => Math.max(0, q - r.designM3h / 3600))
    const left = r.routing.rows.at(-1)!.volumeM3
    expect((volumeOf(r.routing.outflow) + left) / volumeOf(net)).toBeCloseTo(1, 2)
    expect(r.routing.rows[144].inflowM3s).toBeCloseTo(r.peakInflowM3s, 6)
  })

  it('オリフィスあり: 絞る必要がないほど浸透する場合も、寸法は砕石層の厚さまでにする', () => {
    const r = run({ planAreaM2: 9000, permeabilityMh: 5, hasOrifice: true })
    expect(r.orifice!.widthM).toBeLessThanOrEqual(1)
    expect(r.peakOutflowM3s).toBeCloseTo(0, 9)
  })

  it('不足する入力を示す', () => {
    expect(gravelMissing(defaultGravelInput())).toEqual(['集水面積', '設置面積', '飽和透水係数'])
  })
})
