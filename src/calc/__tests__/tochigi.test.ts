import { describe, expect, it } from 'vitest'
import { calcForest, defaultForestInput, type ForestInput } from '../forest'
import { FOREST_STANDARDS } from '../../standards/forest'
import { TOCHIGI_RAINFALL } from '../../standards/rainfall'

const { regions } = TOCHIGI_RAINFALL
const { rules } = FOREST_STANDARDS.tochigi

// 手引 別表の行ごとの 時間雨量 R60、式の分子 a と b、その行に入る地域
type Row = [number, number, number, string]
const TABLE: Record<number, Row[]> = {
  10: [
    [71.3, 6702, 34, 'utsunomiya kamikawachi'], [75, 7500, 40, 'ashikaga kuzu_tanuma tsuga'], [75, 7125, 35, 'sano fujioka'],
    [70, 6300, 30, 'tochigi oyama nogi shimotsuke moka haga nasukarasuyama'], [70, 6650, 35, 'kanuma kusagyu_awano kawachi nishikata'],
    [65, 6175, 35, 'ujiie kitsuregawa_ogawa'], [60, 5400, 30, 'otawara'], [65, 5850, 30, 'bato'], [55, 4950, 30, 'kuroiso_nasu'],
    [55, 5500, 40, 'nikko_sw nikko_ne fujihara_kuriyama'], [55, 5225, 35, 'shiobara'], [60, 6000, 40, 'imaichi_sw imaichi_ne'],
    [60, 6300, 43, 'ashio'], [60, 5700, 35, 'yaita shioya'],
  ],
  30: [
    [83.8, 7880, 34, 'utsunomiya kamikawachi'], [90, 8280, 32, 'ashikaga'], [85, 7480, 28, 'nogi fujioka'],
    [85, 7820, 32, 'sano kuzu_tanuma tochigi tsuga oyama shimotsuke moka'], [80, 7600, 35, 'kanuma kusagyu_awano ujiie kawachi nishikata haga'],
    [80, 8000, 40, 'nasukarasuyama kitsuregawa_ogawa bato'], [75, 7500, 40, 'kuroiso_nasu otawara yaita shioya'],
    [70, 7000, 40, 'imaichi_sw imaichi_ne'], [70, 6650, 35, 'ashio'], [65, 6500, 40, 'nikko_sw nikko_ne fujihara_kuriyama shiobara'],
  ],
  100: [
    [115, 13225, 55, 'utsunomiya shimotsuke kanuma nishikata'], [150, 16500, 50, 'kusagyu_awano kuzu_tanuma ashio nikko_sw imaichi_sw'],
    [100, 9500, 35, 'nasukarasuyama haga moka bato'], [110, 14800, 75, 'fujihara_kuriyama nikko_ne imaichi_ne'],
    [110, 8800, 20, 'sano ashikaga tochigi tsuga fujioka oyama nogi'], [105, 9975, 35, 'shiobara'],
    [130, 11050, 25, 'yaita kuroiso_nasu otawara ujiie kitsuregawa_ogawa kamikawachi'],
  ],
}

const input = (edit: Partial<ForestInput> = {}): ForestInput => {
  const i = defaultForestInput()
  i.areas.before.forest = 4
  i.areas.during.bare = 4
  i.areas.after.bare = 4
  return { ...i, ...edit }
}
const calc = (i: ForestInput, region = 'utsunomiya') => calcForest(i, regions[region].coefficients, 30, rules)

describe('栃木県の降雨強度式', () => {
  it.each([10, 30, 100])('%i年の表の各行と一致し、時間雨量とも合う', (years) => {
    const covered = TABLE[years].flatMap(([r60, a, b, keys]) => keys.split(' ').map((k) => {
      expect([k, regions[k].coefficients[years]]).toEqual([k, { a, b, n: 1 }])
      if (k !== 'ashio' || years !== 10) expect(Math.abs(a / (60 + b) - r60)).toBeLessThan(0.5)   // 足尾の10年は原本の式と時間雨量が合わない
      return k
    }))
    const missing = years === 100 ? ['kawachi', 'shioya'] : []       // 原本の表にない
    expect([...covered, ...missing].sort()).toEqual(Object.keys(regions).sort())
  })
})

describe('栃木県の林地開発許可', () => {
  it('調節容量は手引 第7章の式の値と一致する', () => {
    const r = calc(input()).result!
    const a = 7880, b = 34, f = r.designRunoff
    const rc = (r.allowableDischargeM3s * 360) / (f * 4)
    const t = Math.sqrt((2 * a * b) / rc) - b
    expect(Math.abs(r.criticalDurationMin - t)).toBeLessThan(1)
    expect(Math.abs(r.planStorageM3 - ((a / (t + b) - rc / 2) * t * f * 4) / 6)).toBeLessThan(1.5)
  })

  it('下流の流下能力は面積の比で按分し、流出係数を求めない', () => {
    const r = calc(input({ downstreamCapacityM3s: 2, downstreamAreaHa: 40 })).result!
    expect(r.allowableDischargeM3s).toBeCloseTo(0.2, 9)
    expect(calc(input({ downstreamCapacityM3s: 2 })).errors[0]).toMatch('両方とも')
  })

  it('余水吐は100年確率で、コンクリートは1.2倍、フィルは1.44倍とし、協議が必要なことを知らせる', () => {
    const con = calc(input({ damType: 'concrete' })).result!, fill = calc(input({ damType: 'fill' })).result!
    expect(con.spillway!.returnPeriod).toBe(100)
    expect(con.spillway!.dischargeM3s).toBeCloseTo((1.2 * (13225 / 65) * 4) / 360, 6)
    expect(fill.spillway!.dischargeM3s).toBeCloseTo((1.44 * (13225 / 65) * 4) / 360, 6)
    expect(con.warnings.join()).toMatch('県が認める場合')
  })

  it('掘込式の余裕高は0.6m以上とし、5haを境に余水吐の形式を示す', () => {
    const r = calc(input()).result!
    expect(r.requiredFreeboardM).toBe(0.6)
    expect(r.warnings.join()).toMatch('排水塔形式')
    expect(calc(input({ developmentAreaHa: 5 })).result!.warnings.join()).toMatch('横越流型式')
  })

  it('100年の式が表にない地域は、ダムの余水吐を計算しない', () => {
    expect(calc(input(), 'shioya').errors).toEqual([])
    expect(calc(input({ damType: 'fill' }), 'shioya').errors[0]).toMatch('降雨強度式がない')
  })
})
