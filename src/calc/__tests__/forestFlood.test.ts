import { describe, expect, it } from 'vitest'
import { CHIBA_RAINFALL, IBARAKI_RAINFALL } from '../../standards/rainfall'
import { calcForest, defaultForestInput, type ForestInput } from '../forest'
import { newFloodPoint, type FloodPointInput } from '../forestFlood'
import { checkRelease, releaseOk } from '../releaseCheck'
import { calcReleaseAt } from '../discharge'
import { depthForVolume } from '../structure'
import type { DischargeInput, StructureInput } from '../../types'

const CHIBA = CHIBA_RAINFALL.regions.chiba.coefficients
const point = (x: Partial<FloodPointInput>): FloodPointInput =>
  ({ ...newFloodPoint(), areaHa: 60, runoffC: 0.5, concentrationTimeMin: 30, ...x })

// 集水区域 4 ha、開発前 f0 = 0.5、開発中 f = 1.0
const input = (points: FloodPointInput[], x: Partial<ForestInput> = {}): ForestInput => {
  const i = defaultForestInput()
  i.areas.before.forest = 4
  i.areas.during.bare = 4
  i.areas.after.bare = 4
  return { ...i, sedimentYears: 0, floodPoints: points, ...x }
}
const run = (points: FloodPointInput[], x: Partial<ForestInput> = {}, years = 30) =>
  calcForest(input(points, x), CHIBA, years).result!

// r = a / (t^0.75 + b)。千葉 1/30: 2189, 11.2　1/10: 1695, 10.0　1/5: 1406, 9.3
const r30 = 2189 / (30 ** 0.75 + 11.2), r10 = 1695 / (30 ** 0.75 + 10), r5 = 1406 / (30 ** 0.75 + 9.3)
const Q = (r: number) => (0.5 * r * 60) / 360          // 地点の開発前ピーク流量
const share = (q: number) => (q * 4 * 0.5) / (60 * 0.5) // q = Q0 × a f0 / (A F0)

// 地点の n 年確率の開発前ピーク流量（流出係数 0.5）
const K = (tc: number, areaHa: number, years: number) => (0.5 * (CHIBA[years].a / (tc ** CHIBA[years].n + CHIBA[years].b)) * areaHa) / 360

describe('水害の防止の許容放流量', () => {
  it('30年確率と、流下能力で決まるn年確率の許容放流量を求める', () => {
    const r = run([point({ capacityM3s: 6.5 })])        // Q0(1/10) = 6.19 ≤ 6.5 < Q0(1/30) = 7.59
    const p = r.flood!.points[0]
    expect(p.peakBeforeM3s).toBeCloseTo(Q(r30), 9)
    expect(p.peakAfterM3s).toBeCloseTo((r30 * (60 * 0.5 + 4 * 0.5)) / 360, 9)
    expect(p.increase).toBeCloseTo(2 / 30, 9)
    expect(p.planAllowableM3s).toBeCloseTo(share(Q(r30)), 9)
    expect(r.allowableDischargeM3s).toBeCloseTo(share(Q(r30)), 9)
    expect(r.allowableBasis).toBe('水害の防止（地点1）')
  })

  it('n年は、開発前ピーク流量が流下能力以下となる最も長い確率年とする', () => {
    const n = (capacityM3s: number) => {
      const p = run([point({ capacityM3s })]).flood!.points[0]
      return [p.returnPeriodYears, p.belowTable]
    }
    expect(n(Q(r30) + 0.001)).toEqual([30, false])
    expect(n(Q(r30) - 0.001)).toEqual([10, false])
    expect(n(Q(r10) - 0.001)).toEqual([5, false])
    expect(n(Q(r5) - 0.001)).toEqual([5, true])
    const r = run([point({ capacityM3s: Q(r10) + 0.01 })])
    expect(r.flood!.conditions.map((c) => c.returnPeriodYears)).toEqual([30, 10])
    expect(r.flood!.conditions[1].allowableM3s).toBeCloseTo(share(Q(r10)), 9)
  })

  it('最短の確率年より小さい流下能力では、流下能力の按分値まで絞り、注意を出す', () => {
    const r = run([point({ capacityM3s: 1 })])
    expect(r.flood!.conditions[1].returnPeriodYears).toBe(5)
    expect(r.flood!.conditions[1].allowableM3s).toBeCloseTo(share(1), 9)
    expect(r.warnings.some((w) => w.includes('下回ります'))).toBe(true)
  })

  it('放流量が最小の地点と、流下能力が著しく小さい地点を選ぶ', () => {
    const r = run([
      point({ name: '甲', concentrationTimeMin: 20, capacityM3s: K(20, 60, 5) + 0.01 }),   // 1/5 年まで流下 → k
      point({ name: '乙', concentrationTimeMin: 60, areaHa: 100, capacityM3s: K(60, 100, 10) + 0.01 }),   // 放流量が最小 → j
      point({ name: '丙', concentrationTimeMin: 40, areaHa: 80, capacityM3s: K(40, 80, 10) + 0.01 }),
    ])
    const { points, conditions } = r.flood!
    expect(points.map((p) => [p.name, p.returnPeriodYears, p.status])).toEqual([['甲', 5, 'weaker'], ['乙', 10, 'selected'], ['丙', 10, 'other']])
    expect(r.allowableDischargeM3s).toBe(points[1].planAllowableM3s)
    expect(conditions.map((c) => [c.returnPeriodYears, c.basis])).toEqual([[30, '水害の防止（乙）'], [10, '乙'], [5, '甲']])
  })

  it('到達時間が同じ地点では、入力の順番によらず厳しい地点の条件も課す', () => {
    const weak = point({ name: '甲', areaHa: 109, runoffC: 0.7, concentrationTimeMin: 15, capacityM3s: 2.1 })   // どちらも最短の確率年の流量を下回る
    const other = point({ name: '乙', areaHa: 40, runoffC: 0.65, concentrationTimeMin: 15, capacityM3s: 2.4 })
    const a = run([weak, other]), b = run([other, weak])
    expect(a.floodStorageM3).toBe(b.floodStorageM3)
    const low = Math.min(...a.flood!.points.map((p) => p.periodAllowableM3s))
    for (const r of [a, b]) expect(r.flood!.conditions.at(-1)!.allowableM3s).toBe(low)
    expect(a.flood!.points.find((p) => p.periodAllowableM3s === low)!.status).toBe('weaker')
  })

  it('流下できる地点と増加率1%未満の地点は対象外とし、管理者が必要とした地点は対象とする', () => {
    const capable = point({ capacityM3s: 99 }), minor = point({ areaHa: 500, capacityM3s: 5 })
    const r = run([capable, minor])
    expect(r.flood!.points.map((p) => p.status)).toEqual(['capable', 'minor'])
    expect(r.flood!.conditions).toHaveLength(1)
    expect(r.allowableBasis).toBe('開発前ピーク流量')
    expect(run([{ ...minor, required: true }]).flood!.points[0].status).toBe('selected')
  })

  it('協議値など小さい条件があれば、計画確率年はそちらで決まる', () => {
    const r = run([point({ capacityM3s: 4 })], { agreedDischargeM3s: 0.1 })
    expect(r.allowableDischargeM3s).toBe(0.1)
    expect(r.flood!.conditions[0].allowableM3s).toBe(0.1)
  })

  it('50年確率では30年も n 年の候補になる', () => {
    const r = run([point({ capacityM3s: Q(r30) + 0.01 })], {}, 50)
    expect(r.flood!.conditions.map((c) => c.returnPeriodYears)).toEqual([50, 30])
  })

  it('未入力の地点は判定に含めず、知らせる。地点がなければ以前と同じ結果になる', () => {
    const none = run([])
    expect(none.flood).toBeNull()
    const r = run([newFloodPoint()])
    expect(r.warnings.filter((w) => w.startsWith('地点1: 集水面積・開発前流出係数・洪水到達時間・流下能力（または確率年）が未入力'))).toHaveLength(1)
    expect({ ...r, warnings: [] }).toEqual({ ...none, warnings: [] })
  })

  it('n年確率の容量が大きいときは、その容量を必要貯留量とする', () => {
    const r = run([point({ capacityM3s: 0.01 })])
    const [plan, n] = r.flood!.conditions
    expect(n.storageM3).toBeGreaterThan(plan.storageM3)
    expect(r.planStorageM3).toBe(plan.storageM3)
    expect(r.floodStorageM3).toBe(n.storageM3)
  })

  it('茨城県の地域でも計算できる', () => {
    const r = calcForest(input([point({ capacityM3s: 6 })]), IBARAKI_RAINFALL.regions.mito.coefficients, 30).result!
    expect(r.flood!.conditions.length).toBe(2)
  })
})

describe('水害の防止の放流量の判定', () => {
  const structure: StructureInput = {
    shape: 'trapezoidal', bottomWidthM: 25, poolLengthM: 60, waterDepthM: 2.5, slopeRatio: 1.5, stages: [], lining: 'concrete', freeboardM: 0.3,
  }
  const orifice = (orificeDiameterM: number): DischargeInput => ({ type: 'orifice', orificeDiameterM, orificeCount: 1, weirLengthM: 1 })
  const r = run([point({ capacityM3s: 6.3 })], { sedimentYears: 1 })
  const sill = depthForVolume(structure, r.sedimentM3)!
  const basin = { areaHa: 4, runoffDesign: r.designRunoff, concentrationTimeMin: 10 }
  const check = (discharge: DischargeInput, s = structure) =>
    checkRelease({ conditions: r.flood!.conditions, basin, sedimentM3: r.sedimentM3, structure: s, discharge })!

  it('水位までの容量が、その放流量で必要な容量とつり合う', () => {
    for (const d of [orifice(0.2), orifice(0.35), { ...orifice(0.2), type: 'both' as const }, { ...orifice(0.2), type: 'weir' as const }]) {
      for (const c of check(d).checks) {
        const volume = ((25 + 25 + 3 * c.levelM) / 2) * c.levelM * 60 - r.sedimentM3
        const q = calcReleaseAt(d, 2.5, sill, c.levelM)
        const { a, b, n } = c.condition.coeff
        const rc = (360 * q) / (r.designRunoff * 4)
        const need = Math.max(...Array.from({ length: 1440 }, (_, i) => ((a / ((i + 1) ** n + b) - rc / 2) * 60 * (i + 1) * r.designRunoff * 4) / 360))
        expect(Math.abs(volume - need)).toBeLessThan(1)
        expect(c.outflowM3s).toBeCloseTo(q, 6)
      }
    }
  })

  it('示した孔径では満たし、1mm 大きいと満たさない', () => {
    const { maxOrificeM } = check(orifice(0.2))
    const over = (d: number) => {
      const c = check(orifice(d))
      return c.checks.some((x) => !x.dischargeOk) || calcReleaseAt(orifice(d), 2.5, sill, 2.5) > r.allowableDischargeM3s
    }
    expect(over(maxOrificeM!)).toBe(false)
    expect(over(maxOrificeM! + 0.001)).toBe(true)
  })

  it('孔径が小さすぎて水位が設計水深を超える場合は満たさない', () => {
    const c = check(orifice(0.05), { ...structure, bottomWidthM: 15 })
    expect(c.checks.every((x) => x.dischargeOk)).toBe(true)
    expect(c.checks[0].levelOk).toBe(false)
    expect(releaseOk(c)).toBe(false)
  })

  it('許容放流量がないとき、池の寸法がないときは判定しない', () => {
    const base = { basin, sedimentM3: 0, structure, discharge: orifice(0.2) }
    expect(checkRelease({ ...base, conditions: [{ ...r.flood!.conditions[0], allowableM3s: 0 }] })).toBeNull()
    expect(checkRelease({ ...base, conditions: r.flood!.conditions, structure: { ...structure, poolLengthM: 0 } })).toBeNull()
  })
})
