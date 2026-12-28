import { describe, it, expect } from 'vitest'
import { calcGeneral, defaultGeneralInput, type GeneralInput } from '../general'
import { circleOrificeDischarge, newUpperOrifice, stageDischarge, totalDischarge, type PondOrifice } from '../orifice'
import { GENERAL_STANDARDS } from '../../standards/general'
import { prefectureStandards } from '../../standards/ibaraki'

const circle = (d: number, h: number, count = 1) => circleOrificeDischarge(d, count, 0.6, h)

describe('円形オリフィスの放流量', () => {
  it('満管前は、矩形の堰の式を円の幅で積分した値になる（解析解のある水深で確認）', () => {
    // H = D: ∫ 2√(z(D−z))・√(D−z) dz = 8/15・D^2.5
    expect(circle(1, 1)).toBeCloseTo((2.7 * 8) / 15, 4)
    expect(circle(0.3, 0.3)).toBeCloseTo(2.7 * (8 / 15) * 0.3 ** 2.5, 5)
    // H が小さいとき: 1.5 × 1.8 × π/4・√D・H²
    expect(circle(1, 0.01) / (2.7 * (Math.PI / 4) * 0.01 ** 2)).toBeCloseTo(1, 1)
  })

  it('1.8D 以上はオリフィスの式、間は直線、水深とともに途切れず増える', () => {
    expect(circle(0.25, 1, 2)).toBeCloseTo(2 * 0.6 * (Math.PI / 4) * 0.0625 * Math.sqrt(2 * 9.81 * 0.875), 9)
    expect(circle(1, 1.5)).toBeCloseTo((circle(1, 1.2) + circle(1, 1.8)) / 2, 9)
    expect(circle(1, 0)).toBe(0)
    expect(circle(1, -1)).toBe(0)
    let prev = 0
    for (let h = 0.002; h < 2.5; h += 0.002) {
      const q = circle(1, h)
      expect(q).toBeGreaterThan(prev)
      expect(q - prev).toBeLessThan(0.02)
      prev = q
    }
  })
})

describe('複数段の合計', () => {
  const lower: PondOrifice = { stage: 1, shape: 'rect', widthM: 0.6, heightM: 0.3, count: 1, coeff: 0.6, sillM: 2 }
  const upper: PondOrifice = { stage: 2, shape: 'circle', widthM: 0.25, heightM: 0.25, count: 1, coeff: 0.6, sillM: 2.5 }

  it('別の計算書の数値例（矩形 敷高 2.0 m と円形 敷高 2.5 m）と合う', () => {
    // 10分あたりの放流量 (m³) から換算した値。
    for (const [level, m3] of [[2.279, 95.495], [2.351, 134.723], [2.48, 166.149], [2.506, 171.736]]) {
      expect(Math.abs(stageDischarge(lower, level) * 600 - m3) / m3).toBeLessThan(0.003)
    }
    expect(stageDischarge(upper, 2.506)).toBeCloseTo(0.00004, 5)
    expect(totalDischarge([lower, upper], 2.506)).toBeCloseTo(0.28627, 3)
  })

  it('敷高より低い水位では、その段から放流しない', () => {
    expect(totalDischarge([lower, upper], 2.4)).toBe(stageDischarge(lower, 2.4))
    expect(totalDischarge([lower, upper], 3)).toBeCloseTo(stageDischarge(lower, 3) + circle(0.25, 0.5), 12)
  })
})

describe('調整池のオリフィスの設定', () => {
  const QA = 0.05
  const run = (input: Partial<GeneralInput>, qa = QA) => calcGeneral({
    input: { ...defaultGeneralInput(), areas: { impervious: 1, pervious: 1 }, ...input }, standard: GENERAL_STANDARDS.chiba,
    rainfall: prefectureStandards.chiba.rainfall.regions.chiba.coefficients, returnPeriod: 50,
    allowableDischargeM3s: qa, concentrationTimeMin: 10,
    structure: { shape: 'trapezoidal', bottomWidthM: 20, poolLengthM: 60, waterDepthM: 3, slopeRatio: 1.5, stages: [], lining: 'concrete', freeboardM: 0.3 },
  }).result!
  const rect = (sillM: number, widthM: number, heightM = widthM) => ({ ...newUpperOrifice(), sillM, widthM, heightM })

  it('円形の内径も、許容放流量以下となる最大の値を 1mm 単位で自動設定する', () => {
    const auto = run({ orificeShape: 'circle' }).exact!
    const d = auto.orifices[0].widthM
    expect(auto.orifices[0].shape).toBe('circle')
    expect(auto.routing.maxOutflowM3s).toBeLessThanOrEqual(QA)
    expect(run({ orificeShape: 'circle', orificeDiameterM: d + 0.001 }).exact!.routing.maxOutflowM3s).toBeGreaterThan(QA)
    // 断面積は正方形とほぼ同じになる
    const s = run({}).exact!.orifices[0].widthM
    expect((Math.PI / 4) * d * d / (s * s)).toBeCloseTo(1, 1)
  })

  it('上の段があると、合計が許容放流量以下となる最大の1段目を選ぶ', () => {
    const upperOrifices = [rect(1.5, 0.08), { ...newUpperOrifice(), shape: 'circle' as const, sillM: 1.8, diameterM: 0.06 }]
    const auto = run({ upperOrifices }).exact!
    const d = auto.orifices[0].widthM
    expect(auto.orifices.map((o) => o.stage)).toEqual([1, 2, 3])
    expect(auto.routing.maxOutflowM3s).toBeLessThanOrEqual(QA)
    expect(totalDischarge(auto.orifices, auto.highWaterDepthM)).toBeCloseTo(auto.routing.maxOutflowM3s, 6)
    expect(d).toBeLessThan(run({}).exact!.orifices[0].widthM)
    for (const wider of [0.001, 0.005, 0.02, 0.05]) {
      const q = run({ upperOrifices, orificeWidthM: d + wider, orificeHeightM: d + wider }).exact!.routing.maxOutflowM3s
      expect(q).toBeGreaterThan(QA)
    }
  })

  it('どの寸法でも許容放流量を超える場合は警告する', () => {
    const r = run({ upperOrifices: [rect(0.5, 0.5)] })
    expect(r.exact!.routing.maxOutflowM3s).toBeGreaterThan(QA)
    expect(r.warnings.join()).toContain('最大放流量が許容放流量を超えています')
  })

  it('未入力の段は見込まず、堆砂面より低い敷高は堆砂面とし、水位が届かない段は知らせる', () => {
    const base = run({})
    const blank = run({ upperOrifices: [newUpperOrifice()] })
    expect(blank.floodStorageM3).toBe(base.floodStorageM3)
    expect(blank.exact!.orifices).toEqual(base.exact!.orifices)
    expect(blank.warnings.join()).toContain('2段目は、敷高か寸法が未入力')
    const low = run({ upperOrifices: [rect(0.05, 0.05)] })
    expect(low.exact!.orifices[1].sillM).toBe(low.exact!.sedimentDepthM)
    expect(low.warnings.join()).toContain('設計堆砂面より低い')
    const high = run({ upperOrifices: [rect(9, 0.3)] })
    expect(high.exact!.orifices[0]).toEqual(base.exact!.orifices[0])
    expect(high.floodStorageM3).toBe(base.floodStorageM3)
    expect(high.warnings.join()).toContain('計画降雨では放流しません')
  })

  it('手引の最小寸法 5cm より小さい段は知らせる', () => {
    expect(run({}).exact!.orificeWarnings).toEqual([])
    expect(run({ upperOrifices: [rect(1.5, 0.04)] }).warnings.join()).toContain('2段目が標準の最小寸法（5 cm、')
  })

  it('洪水調節が不要なら、オリフィスの段も警告も出さない', () => {
    const r = run({ upperOrifices: [newUpperOrifice()] }, 5)
    expect(r.exact!.orifices).toEqual([])
    expect(r.exact!.orificeWarnings).toEqual([])
  })
})
