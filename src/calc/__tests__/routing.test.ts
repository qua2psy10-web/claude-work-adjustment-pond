import { describe, it, expect } from 'vitest'
import { hydrograph, rearConcentratedRain, rectOrificeDischarge, routeStorage, sizeSquareOrifice, type RectOrifice, type StageVolume } from '../routing'
import { exampleVolumeAt } from './designExample'
import { calcPeakFlow } from '../hydrology'
import { CHIBA_RAINFALL } from '../../standards/rainfall'

const coeffOf = (region: string) => CHIBA_RAINFALL.regions[region].coefficients[50]

function solve(region: string, areaHa: number, runoff: number, qa: number, volumeAt: StageVolume) {
  const rain = rearConcentratedRain(coeffOf(region), 10)
  const flows = rain.map((x) => calcPeakFlow(runoff, x, areaHa))
  const route = (orifice: RectOrifice) =>
    routeStorage({ rain, tc: 10, inflow: hydrograph(flows, 10), volumeAt, orifice, untilPeak: true })
  const orifice = sizeSquareOrifice(route, qa, 1, 0.6)
  return { orifice, r: route(orifice) }
}

describe('後方集中型降雨（手引の解説 表-9）', () => {
  it('千葉 1/50・10分間隔の降雨波形と24時間雨量が一致する', () => {
    const rain = rearConcentratedRain(coeffOf('chiba'), 10)
    expect(rain).toHaveLength(144)
    const expected: [number, number][] = [[10, 2.85], [540, 4.14], [1200, 12.25], [1400, 46.33], [1420, 67.61], [1430, 89.21], [1440, 139.19]]
    for (const [t, r] of expected) expect(rain[t / 10 - 1]).toBeCloseTo(r, 1)
    expect(rain.reduce((s, r) => s + r / 6, 0)).toBeCloseTo(238.29, 1)
  })

  it('到達時間が24時間を割り切らない場合は端数を切り上げる', () => {
    expect(rearConcentratedRain(coeffOf('chiba'), 13)).toHaveLength(111)
  })
})

describe('オリフィス放流量（5-8式）', () => {
  it('堰・遷移・オリフィスの各区間が連続する', () => {
    const o = { widthM: 0.2, heightM: 0.2, count: 1, coeff: 0.6 }
    expect(rectOrificeDischarge(o, 0.1)).toBeCloseTo(1.8 * 0.2 * 0.1 ** 1.5, 10)
    expect(rectOrificeDischarge(o, 0.24 + 1e-9)).toBeCloseTo(rectOrificeDischarge(o, 0.24), 6)
    expect(rectOrificeDischarge(o, 0.36 - 1e-9)).toBeCloseTo(rectOrificeDischarge(o, 0.36), 6)
    expect(rectOrificeDischarge(o, 2)).toBeCloseTo(0.6 * 0.04 * Math.sqrt(19.62 * 1.9), 10)
  })
})

describe('貯留追跡計算', () => {
  it('手引の解説 設計例（調整池単独）: 11,344 m³、水深 5.459 m、口径 0.195 m', () => {
    const { orifice, r } = solve('chiba', 9.45, 0.877, 0.236, exampleVolumeAt)
    expect(Math.abs(orifice.widthM - 0.195)).toBeLessThan(0.0015)
    expect(Math.abs(r.maxVolumeM3 / 11344 - 1)).toBeLessThan(0.005)
    expect(Math.abs(r.maxDepthM - 5.459)).toBeLessThan(0.02)
    expect(r.maxOutflowM3s).toBeLessThanOrEqual(0.236)
    expect(r.rows.find((x) => x.t === 1440)!.inflowM3s).toBeCloseTo(3.204, 2)
  })

  // 手引 資料-2 早見表（1/50、浸透強度 0）。調整池面積は開発面積の5%、洪水到達時間10分。
  // 全欄（136値）との差は -0.2～+1.2%。ただし我孫子 f=0.90・qc=0.040 の 981 は前後の欄の並びから
  // 外れており（計算値 約937）、誤植とみられるため対象から外した
  const F = [0.72, 0.8, 0.9]
  const lookup: [string, number[], number[][]][] = [
    ['abiko', [0.025, 0.035], [[889, 702], [1052, 839], [1267, 1026]]],
    ['yokotone', [0.025, 0.04], [[1206, 991], [1391, 1153]]],
    ['choshi', [0.025, 0.04], [[1294, 990], [1514, 1174], [1793, 1414]]],
    ['matsudo', [0.025, 0.04], [[1264, 920], [1490, 1104], [1776, 1353]]],
    ['chiba', [0.025, 0.04], [[985, 769], [1147, 906], [1357, 1084]]],
    ['katsuura', [0.035, 0.05], [[1491, 1248], [1732, 1464], [2044, 1745]]],
    ['tateyama', [0.035, 0.05], [[1262, 1001], [1487, 1194], [1780, 1448]]],
  ]
  it.each(lookup)('早見表 %s と 1.5%% 以内で一致する', (region, qcs, table) => {
    table.forEach((row, i) => row.forEach((expected, j) => {
      const { r } = solve(region, 1, F[i], qcs[j], (h) => 500 * h)
      expect(Math.abs(r.maxVolumeM3 / expected - 1)).toBeLessThan(0.015)
    }))
  })

  it('水量が保存される（流入量 = 放流量 + 残留量）', () => {
    const rain = rearConcentratedRain(coeffOf('chiba'), 30)
    const r = routeStorage({ rain, tc: 30, inflow: hydrograph(rain.map((x) => calcPeakFlow(0.8, x, 2)), 30), volumeAt: (h) => 800 * h, orifice: { widthM: 0.2, heightM: 0.2, count: 1, coeff: 0.6 } })
    const inflow = rain.reduce((s, x) => s + x, 0) * 0.5 * 0.8 * 2 * 10
    const out = r.rows.slice(1).reduce((s, x, i) => s + ((x.outflowM3s + r.rows[i].outflowM3s) / 2) * 1800, 0)
    expect((out + r.rows[r.rows.length - 1].volumeM3) / inflow).toBeCloseTo(1, 2)
  })
})
