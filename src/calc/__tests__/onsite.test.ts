import { describe, it, expect } from 'vitest'
import { calcOnsite, defaultOnsiteInput, type OnsiteInput } from '../onsite'
import { calcInfiltration, defaultInfiltrationInput, infiltrationFlows, newFacility } from '../infiltration'
import { hydrograph, rearConcentratedRain, routeStorage, sizeSquareOrifice, type RectOrifice } from '../routing'
import { exampleVolumeAt } from './designExample'
import { GENERAL_STANDARDS } from '../../standards/general'
import { CHIBA_RAINFALL } from '../../standards/rainfall'

const surfaces = GENERAL_STANDARDS.chiba.surfaces
const rain = rearConcentratedRain(CHIBA_RAINFALL.regions.chiba.coefficients[50], 10)
const QA = 0.236, AREA = 9.45

// 集水区域の流出量。treated は不浸透域のうち浸透処理する面積
function zoneFlows(impervious: number, pervious: number, treated: number, designM3h: number): number[] {
  const { result } = calcInfiltration({
    ...defaultInfiltrationInput(), enabled: true, treated: { impervious: treated },
    facilities: [{ ...newFacility('other'), unitM3h: designM3h, quantity: 1 }],
  }, surfaces, [impervious, pervious], 1)
  const z = infiltrationFlows(rain, result!)
  return z.treated.map((q, i) => q + z.untreated[i])
}

// 商業施設（屋根・駐車場 1.944 ha、芝地他 0.216 ha）。駐車場 10,800 m² に貯留し、深さ 0.3 m の側溝の底から放流する
const commercial = () => hydrograph(zoneFlows(1.944, 0.216, 1.944, 302.148), 10)
const onsite = (o: Partial<OnsiteInput> = {}, inflow = commercial()) => calcOnsite({
  input: { ...defaultOnsiteInput(), enabled: true, storageAreaM2: 10800, ...o },
  areaHa: 2.16, runoff: 0.96, rain, tc: 10, inflow, specificDischarge: QA / AREA,
})

const volumeOf = (q: number[]) => q.reduce((s, x) => s + x * 60, 0)

describe('オンサイト貯留施設（手引の解説 計算例-1 の6、表-15）', () => {
  const r = onsite()

  it('オンサイト貯留施設: 流入 0.718、放流 0.054 m³/s、1,153 m³、水深 0.107 m、口径 0.190 m', () => {
    expect(r.peakInflowM3s).toBeCloseTo(0.718, 2)
    expect(r.allowableM3s).toBeCloseTo(0.054, 3)
    expect(r.routing.maxOutflowM3s).toBeCloseTo(0.054, 3)
    expect(Math.abs(r.routing.maxVolumeM3 / 1153 - 1)).toBeLessThan(0.01)
    expect(Math.abs(r.depthM - 0.107)).toBeLessThan(0.002)
    expect(Math.abs(r.orifice.widthM - 0.19)).toBeLessThan(0.0025)
    // 図-13: 降雨終了（24時間）から約6.5時間で駐車場の貯留がなくなる
    expect(r.drainMin! / 60).toBeGreaterThan(5.5)
    expect(r.drainMin! / 60).toBeLessThan(7)
    expect(r.warnings).toEqual([])
  })

  it('調整池: 流入 2.383 m³/s、6,384 m³、水深 3.648 m、口径 0.217 m', () => {
    const direct = hydrograph(zoneFlows(6.549 - 1.944, 2.901 - 0.216, 2.385, 263.004), 10)
    const inflow = direct.map((q, i) => q + r.routing.outflow[i])
    expect(Math.max(...inflow)).toBeCloseTo(2.383, 2)
    const route = (orifice: RectOrifice) => routeStorage({ rain, tc: 10, inflow, volumeAt: exampleVolumeAt, orifice, untilPeak: true })
    const orifice = sizeSquareOrifice(route, QA, 1, 0.6)
    const pond = route(orifice)
    expect(Math.abs(orifice.widthM - 0.217)).toBeLessThan(0.0015)
    expect(Math.abs(pond.maxVolumeM3 / 6384 - 1)).toBeLessThan(0.01)
    expect(Math.abs(pond.maxDepthM - 3.648)).toBeLessThan(0.03)
  })

  it('流入量の総量と、放流量の総量・残った貯留量がつり合う（満水で越流する場合も）', () => {
    for (const depth of [0.3, 0.05]) {
      const x = onsite({ maxDepthM: depth })
      expect(volumeOf(x.routing.outflow) / volumeOf(commercial())).toBeCloseTo(1, 3)
    }
  })

  it('満水になると容量で頭打ちになり、越流を警告する', () => {
    const x = onsite({ maxDepthM: 0.05 })
    expect(x.routing.maxVolumeM3).toBeCloseTo(540, 6)
    expect(x.routing.maxOverflowM3s).toBeGreaterThan(0.3)
    expect(x.routing.maxOutflowM3s).toBeLessThanOrEqual(x.allowableM3s)
    expect(x.warnings.join()).toContain('満水')
  })

  it('自動のオリフィスは標準の最小寸法 5 cm を下回らない。深い貯留は警告する', () => {
    const x = onsite({ allowableM3s: 0.001, maxDepthM: 0.4 })
    expect(x.orifice.widthM).toBe(0.05)
    expect(x.warnings.join()).toContain('5 cm 角')
    expect(x.warnings.join()).toContain('0.3 m を超えて')
  })
})
