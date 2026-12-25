import { describe, it, expect } from 'vitest'
import { calcOutlet, defaultOutletInput, pipeFlow, requiredDiameter, type OutletInput } from '../outlet'

const run = (o: Partial<OutletInput>, p: Partial<Parameters<typeof calcOutlet>[0]> = {}) => calcOutlet({
  input: { ...defaultOutletInput(), slopeInv: 330, ...o },
  allowableM3s: 0.236, dischargeM3s: 0.2355, controlled: true, spillwayFlowM3s: null, ...p,
})

describe('放流管の口径（手引の解説 6-2 式）', () => {
  it('設計例: Q = 0.236 m³/s、I = 1/330、n = 0.015 → 0.590 m、φ600', () => {
    const r = run({})!
    expect(r.flowM3s).toBe(0.236)
    expect(Math.abs(r.requiredM - 0.59)).toBeLessThan(0.001)
    expect(r.diameterMm).toBe(600)
    expect(r.ok).toBe(true)
  })

  it('必要な内径ちょうどなら、流水断面積は全断面の 3/4、水深は 0.702D になる', () => {
    for (const [q, slope, n] of [[0.236, 330, 0.015], [2, 100, 0.013], [0.01, 1000, 0.015]]) {
      const flow = pipeFlow(q, requiredDiameter(q, slope, n), slope, n)!
      expect(Math.abs(flow.areaRatio - 0.75)).toBeLessThan(0.002)
      expect(Math.abs(flow.depthRatio - 0.702)).toBeLessThan(0.002)
    }
  })

  it('等流の流量は、流水断面積 × 流速と一致する', () => {
    const { flow } = run({})!
    expect(flow!.areaRatio * (Math.PI * 0.36) / 4 * flow!.velocityMs).toBeCloseTo(0.236, 6)
    expect(flow!.areaRatio).toBeLessThan(0.75)
  })

  it('採用する内径が足りなければ NG とし、流せない場合は水深を出さない', () => {
    expect(run({ diameterMm: 590 })!.ok).toBe(false)
    expect(run({ diameterMm: 590 })!.flow!.areaRatio).toBeGreaterThan(0.75)
    expect(run({ diameterMm: 300 })).toMatchObject({ ok: false, flow: null, autoSized: false })
  })

  it('立坑型洪水吐きは設計流量を加える。余水吐がなければ加えない', () => {
    expect(run({ shaftSpillway: true }, { spillwayFlowM3s: 4.9 })!.flowM3s).toBeCloseTo(5.136, 10)
    expect(run({ shaftSpillway: true })!.flowM3s).toBe(0.236)
    expect(run({}, { spillwayFlowM3s: 4.9 })!.flowM3s).toBe(0.236)
  })

  it('放流量が許容放流量を超えるときは大きい方、調節しないときは実際の流量を使う', () => {
    expect(run({}, { dischargeM3s: 0.3 })!.flowM3s).toBe(0.3)
    expect(run({}, { dischargeM3s: 0.1, controlled: false })!.flowM3s).toBe(0.1)
  })

  it('勾配が未入力なら計算しない。大口径は呼び径の範囲を超えても 100 mm 単位で求める', () => {
    expect(run({ slopeInv: 0 })).toBeNull()
    const r = run({ slopeInv: 1000 }, { allowableM3s: 40 })!
    expect(r.diameterMm % 100).toBe(0)
    expect(r.diameterMm).toBeGreaterThan(3000)
    expect(r.ok).toBe(true)
  })
})
