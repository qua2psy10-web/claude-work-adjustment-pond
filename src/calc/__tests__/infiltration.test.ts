import { describe, it, expect } from 'vitest'
import {
  calcInfiltration, defaultInfiltrationInput, infiltrationFlows, newFacility, specificInfiltration,
  type Facility, type InfiltrationInput,
} from '../infiltration'
import { hydrograph, rearConcentratedRain, routeStorage, sizeSquareOrifice, type RectOrifice, type StageVolume } from '../routing'
import { exampleVolumeAt } from './designExample'
import { GENERAL_STANDARDS } from '../../standards/general'
import { CHIBA_RAINFALL } from '../../standards/rainfall'

const surfaces = GENERAL_STANDARDS.chiba.surfaces
const rainOf = (region: string) => rearConcentratedRain(CHIBA_RAINFALL.regions[region].coefficients[50], 10)
const facility = (f: Partial<Facility> & Pick<Facility, 'type'>): Facility => ({ ...newFacility(f.type), ...f })
const input = (o: Partial<InfiltrationInput>): InfiltrationInput => ({ ...defaultInfiltrationInput(), enabled: true, ...o })

function solve(rain: number[], flows: number[], qa: number, volumeAt: StageVolume) {
  const route = (orifice: RectOrifice) => routeStorage({ rain, tc: 10, inflow: hydrograph(flows, 10), volumeAt, orifice, untilPeak: true })
  const orifice = sizeSquareOrifice(route, qa, 1, 0.6)
  return { orifice, r: route(orifice) }
}

describe('比浸透量・単位設計浸透量（手引の解説 表3-6・表3-7）', () => {
  const rows: [Facility, number][] = [
    [facility({ type: 'pit', widthM: 0.7, headM: 0.7 }), 6.656],
    [facility({ type: 'pit', widthM: 0.6, headM: 0.4 }), 3.81],
    [facility({ type: 'pit', widthM: 0.6, headM: 0.8 }), 6.53],
    [facility({ type: 'trench', widthM: 0.6, headM: 0.7 }), 3.646],
    [facility({ type: 'trench', widthM: 0.6, headM: 0.6 }), 3.337],
    [facility({ type: 'pavement', headM: 0.3 }), 1.291],
  ]
  it.each(rows)('比浸透量 %o → %s m²', (f, k) => {
    expect(Math.abs(specificInfiltration(f) - k)).toBeLessThan(0.006)
  })

  it('k0 = 0.1 m/h の単位設計浸透量が表3-7と一致する', () => {
    const { result } = calcInfiltration(input({
      treated: { impervious: 1 }, permeabilityMh: 0.1,
      facilities: [facility({ type: 'pit', quantity: 1 }), facility({ type: 'trench', quantity: 1 }), facility({ type: 'pavement', quantity: 1 })],
    }), surfaces, [1, 0], 1)
    const [pit, trench, pavement] = result!.facilities.map((f) => f.unitM3h)
    expect(pit).toBeCloseTo(0.432, 2)
    expect(trench).toBeCloseTo(0.296, 2)
    expect(Math.abs(pavement - 0.0104)).toBeLessThan(0.0001) // 表は途中の値を丸めている
  })
})

describe('流出抑制効果', () => {
  it('手引の解説 設計例（浸透施設併用）: Ir 13.05 mm/h、流入 3.047 m³/s、7,613 m³、水深 4.131 m、口径 0.211 m', () => {
    const { result } = calcInfiltration(input({
      treated: { impervious: 4.329 },
      facilities: [
        facility({ type: 'other', unitM3h: 0.552, quantity: 241 }),
        facility({ type: 'other', unitM3h: 0.33, quantity: 884 }),
        facility({ type: 'other', unitM3h: 0.013, quantity: 10800 }),
      ],
    }), surfaces, [6.549, 9.45 - 6.549], 1)
    expect(result!.designM3h).toBeCloseTo(565.1, 0)
    expect(result!.intensityMmhr).toBeCloseTo(13.05, 1)
    expect(result!.treatedRunoff).toBe(1)
    expect(result!.untreatedRunoff).toBeCloseTo(0.773, 3)

    const rain = rainOf('chiba')
    const zones = infiltrationFlows(rain, result!)
    // 表-9: 処理区域の流出は 1220 分から始まり、最後に 1.517 / 1.531 m³/s となる
    expect(zones.treated[120]).toBe(0)
    expect(zones.treated[121]).toBeGreaterThan(0)
    expect(zones.treated[143]).toBeCloseTo(1.517, 2)
    expect(zones.untreated[143]).toBeCloseTo(1.531, 2)
    const flows = zones.treated.map((q, i) => q + zones.untreated[i])
    expect(flows.reduce((s, q) => s + q * 600, 0) / 12970).toBeCloseTo(1, 2)

    const { orifice, r } = solve(rain, flows, 0.236, exampleVolumeAt)
    expect(Math.abs(orifice.widthM - 0.211)).toBeLessThan(0.0015)
    expect(Math.abs(r.maxVolumeM3 / 7613 - 1)).toBeLessThan(0.005)
    expect(Math.abs(r.maxDepthM - 4.131)).toBeLessThan(0.02)
  })

  // 手引 資料-2 早見表（1/50、f=0.8）。行: 設計浸透強度 5・10・15 mm/h、列: 浸透処理面積率 20・40・60・80・100%
  const lookup: [string, number, number[][]][] = [
    ['abiko', 0.025, [[931, 828, 744, 676, 620], [865, 708, 588, 505, 437], [830, 647, 507, 412, 337]]],
    ['yokotone', 0.025, [[1284, 1189, 1106, 1038, 976], [1226, 1079, 954, 852, 765], [1190, 1010, 855, 732, 630]]],
    ['choshi', 0.025, [[1368, 1241, 1132, 1042, 965], [1285, 1088, 927, 805, 711], [1247, 1005, 811, 668, 564]]],
    ['matsudo', 0.025, [[1334, 1199, 1081, 985, 901], [1241, 1028, 853, 722, 623], [1189, 930, 719, 570, 462]]],
    ['chiba', 0.025, [[1044, 951, 874, 810, 753], [987, 845, 729, 639, 562], [952, 781, 639, 532, 443]]],
    ['katsuura', 0.035, [[1617, 1514, 1424, 1345, 1274], [1540, 1370, 1226, 1109, 1009], [1488, 1273, 1091, 947, 829]]],
    ['tateyama', 0.035, [[1369, 1265, 1174, 1095, 1025], [1286, 1114, 972, 861, 767], [1232, 1014, 837, 704, 597]]],
  ]
  it.each(lookup)('早見表 %s の浸透ありの値と 1.5%% 以内で一致する', (region, qc, table) => {
    const rain = rainOf(region)
    table.forEach((row, i) => row.forEach((expected, j) => {
      const a = 0.1 * (j + 1), ir = 5 * (i + 1)
      const { result } = calcInfiltration(input({
        treated: { impervious: a, pervious: a },
        facilities: [facility({ type: 'other', unitM3h: ir * 2 * a * 10, quantity: 1 })],
      }), surfaces, [0.5, 0.5], 1)
      const z = infiltrationFlows(rain, result!)
      const { r } = solve(rain, z.treated.map((q, k) => q + z.untreated[k]), qc, (h) => 500 * h)
      expect(Math.abs(r.maxVolumeM3 / expected - 1)).toBeLessThan(0.015)
    }))
  })
})

describe('入力の確認', () => {
  const ok = { treated: { impervious: 1 }, permeabilityMh: 0.1, facilities: [facility({ type: 'pit', quantity: 10 })] }
  const run = (o: Partial<InfiltrationInput>) => calcInfiltration(input({ ...ok, ...o }), surfaces, [1, 1], 1)

  it('必要な値がなければ効果を見込まず、何が足りないかを示す', () => {
    for (const [o, word] of [
      [{ treated: {} }, '浸透処理面積'], [{ permeabilityMh: 0 }, '飽和透水係数'], [{ facilities: [] }, '数量'],
      [{ facilities: [facility({ type: 'other', quantity: 5 })] }, '単位設計浸透量'],
      [{ facilities: [facility({ type: 'pit', quantity: 5, headM: 0 })] }, '設計水頭'],
    ] as [Partial<InfiltrationInput>, string][]) {
      const r = run(o)
      expect(r.result).toBeNull()
      expect(r.warnings.join()).toContain(word)
    }
    expect(run({}).result).not.toBeNull()
    expect(run({ enabled: false }).result).toBeNull()
  })

  it('処理面積が区分の面積を超えたらエラー、寸法が算定式の範囲外なら警告する', () => {
    expect(run({ treated: { impervious: 1.1 } }).error).toContain('不浸透域')
    expect(run({ facilities: [facility({ type: 'trench', quantity: 5, widthM: 2 })] }).warnings.join()).toContain('適用範囲')
  })
})
