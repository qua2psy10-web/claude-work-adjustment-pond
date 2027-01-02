import { describe, it, expect } from 'vitest'
import { calcGeneral, checkGeneral, defaultGeneralInput, type GeneralInput } from '../general'
import { GENERAL_STANDARDS } from '../../standards/general'
import { IBARAKI_RAINFALL } from '../../standards/rainfall'
import { prefectureStandards } from '../../standards/ibaraki'
import type { StructureInput } from '../../types'
import { calcPoolVolume } from '../structure'
import { defaultInfiltrationInput, newFacility } from '../infiltration'
import { defaultOnsiteInput } from '../onsite'

const pond: StructureInput = {
  shape: 'trapezoidal', bottomWidthM: 20, poolLengthM: 60, waterDepthM: 3, slopeRatio: 1.5, stages: [], lining: 'concrete', freeboardM: 0.3,
}

const run = (
  pref: string, region: string, input: Partial<GeneralInput>,
  o: { y?: number; qa?: number; tc?: number; structure?: StructureInput } = {},
) =>
  calcGeneral({
    input: { ...defaultGeneralInput(), ...input }, standard: GENERAL_STANDARDS[pref],
    rainfall: prefectureStandards[pref].rainfall.regions[region].coefficients,
    returnPeriod: o.y ?? GENERAL_STANDARDS[pref].standardReturnPeriod,
    allowableDischargeM3s: o.qa ?? 0.2, concentrationTimeMin: o.tc ?? 10,
    structure: o.structure ?? pond,
  })

describe('calcGeneral 茨城県', () => {
  it('つくば市の計算例: 流出係数 0.794、余水吐 2.308 m³/s、堆砂量 6.3 m³', () => {
    const { result: r } = run('ibaraki', 'tateno', {
      areas: { developed: 4.2, undeveloped: 1.2 }, sedimentYears: 1, pondType: 'fill', spillwayWidthM: 7.5,
    })
    expect(r!.runoff).toBeCloseTo(0.794, 3)
    expect(r!.spillway!.returnPeriod).toBe(30)
    expect(r!.spillway!.dischargeM3s).toBeCloseTo(2.308, 2)
    expect(r!.sedimentM3).toBe(7) // 6.3 を切り上げ
    expect(r!.requiredStorageM3).toBe(r!.floodStorageM3 + 7)
  })

  it('堆砂量は開発面積 5ha を境に区分を自動で切り替え、開発しない土地は含めない', () => {
    expect(run('ibaraki', 'mito', { areas: { developed: 4.99, undeveloped: 3 } }).result!.sedimentM3).toBe(75)
    expect(run('ibaraki', 'mito', { areas: { developed: 5, undeveloped: 3 } }).result!.sedimentM3).toBe(750)
  })

  it('県の標準より短い確率年は警告する', () => {
    const areas = { developed: 2 }
    expect(run('ibaraki', 'mito', { areas }, { y: 10 }).result!.warnings.join()).toContain('1/30')
    expect(run('ibaraki', 'mito', { areas }).result!.warnings.join()).not.toContain('1/30')
  })

  it('開発面積 5ha 以上では、第10条の原則と、余水吐の規模の食い違いを知らせる', () => {
    const small = run('ibaraki', 'mito', { areas: { developed: 4.99 }, pondType: 'fill' }).result!
    expect(small.spillway!.returnPeriod).toBe(30)
    expect(small.spillwayCases).toEqual([])
    expect(small.warnings.join()).not.toContain('第10条')
    const r = run('ibaraki', 'mito', { areas: { developed: 5 }, pondType: 'fill' }).result!
    expect(r.spillwayCases).toMatchObject([{ returnPeriod: 200, factor: 1.2 }, { returnPeriod: 100, factor: 1.44 }])
    expect(r.spillwayCases[1].dischargeM3s / r.spillwayCases[0].dischargeM3s).toBeGreaterThan(1.02)
    expect(r.spillway).toEqual(r.spillwayCases[1])                // 大きいほうで設計する
    expect(r.requiredFreeboardM).toBe(r.spillwayCases[1].headM)   // 第21条: 水位が堤体の高さを超えないこと
    expect(r.warnings.join()).toContain('第10条')
    expect(r.warnings.join()).toContain('1/100 年 × 1.44')
  })

  it('許容放流量の比流量が 2.0 m³/s/km² より小さいと、必要な降雨継続時間を知らせる', () => {
    const { advice } = GENERAL_STANDARDS.ibaraki
    const text = (allowableM3s: number) => advice!({ developedHa: 10, areaHa: 10, allowableM3s, article10: false, pondType: 'excavated' }).join()
    expect(text(0.2)).not.toContain('比流量')
    expect(text(0.15)).toContain('48時間とする')
    expect(text(0.1)).toContain('72時間とする')
    expect(text(0.099)).toContain('72時間を超える時間とする')
  })
})

describe('calcGeneral 千葉県', () => {
  it('手引の解説の設計例: 堆砂量 1,418 / 142 m³、洪水吐き 4.44 m³/s（許容放流量を控除した値）', () => {
    const imp = (9.45 * (0.852 - 0.6)) / 0.4
    const areas = { impervious: imp, pervious: 9.45 - imp }
    const a = run('chiba', 'chiba', { areas, pondType: 'fill', spillwayWidthM: 10 }, { qa: 0.236 }).result!
    expect(a.runoff).toBeCloseTo(0.852, 6)
    expect(a.sedimentM3).toBe(1418)
    expect(a.spillway!.intensityMmhr).toBeCloseTo(175.9, 0)
    // 設計例は許容放流量を差し引く。本計算は手引第8条の「流入量の1.2倍」とし、差し引かない
    expect(a.spillway!.dischargeM3s - 1.2 * 0.236).toBeCloseTo(4.44, 1)
    expect(run('chiba', 'chiba', { areas, sedimentOption: 'completed' }).result!.sedimentM3).toBe(142)
  })

  it('不浸透面積率50%で 0.8、上限 0.9 は選択した場合だけ適用する', () => {
    expect(run('chiba', 'chiba', { areas: { impervious: 1, pervious: 1 } }).result!.runoff).toBeCloseTo(0.8, 10)
    expect(run('chiba', 'chiba', { areas: { impervious: 2 } }).result!.runoff).toBe(1)
    expect(run('chiba', 'chiba', { areas: { impervious: 2 }, capRunoff: true }).result!.runoff).toBe(0.9)
  })
})

describe('calcGeneral 千葉県の厳密計算法', () => {
  it('余水吐は流量係数 1.8 とし、手引の解説 計算例-1（f=0.88、Q=4.875 m³/s、L=10.8 m、H=0.4 m）と一致する', () => {
    const s = run('chiba', 'chiba', { areas: { impervious: 6.615, pervious: 2.835 }, pondType: 'fill', spillwayWidthM: 10.76 }, { qa: 0.236, tc: 10 }).result!.spillway!
    expect(s.coeff).toBe(1.8)
    expect(s.dischargeM3s).toBeCloseTo(4.875, 2)
    expect(s.headM).toBeCloseTo(0.4, 2)
  })

  const areas = { impervious: 1, pervious: 1 }

  it('既定で厳密計算法を使い、早見表（1/50・f=0.8・0.025 m³/s/ha → 1,147 m³/ha）に近い値になる', () => {
    const r = run('chiba', 'chiba', { areas }, { qa: 0.05 }).result!
    expect(Math.abs(r.floodStorageM3 / (2 * 1147) - 1)).toBeLessThan(0.05)
    expect(r.exact!.autoSized).toBe(true)
    expect(r.exact!.routing.maxOutflowM3s).toBeLessThanOrEqual(0.05)
    expect(r.exact!.routing.maxOutflowM3s).toBeGreaterThan(0.048)
    expect(r.requiredStorageM3).toBe(r.floodStorageM3 + 300)
  })

  it('オリフィスを大きくすると放流量超過を警告し、小さくすると必要貯留量が増える', () => {
    const auto = run('chiba', 'chiba', { areas }, { qa: 0.05 }).result!
    const d = auto.exact!.orifices[0].widthM
    const big = run('chiba', 'chiba', { areas, orificeWidthM: d + 0.03, orificeHeightM: d + 0.03 }, { qa: 0.05 }).result!
    const small = run('chiba', 'chiba', { areas, orificeWidthM: d - 0.03, orificeHeightM: d - 0.03 }, { qa: 0.05 }).result!
    expect(big.warnings.join()).toContain('最大放流量が許容放流量を超えています')
    expect(small.floodStorageM3).toBeGreaterThan(auto.floodStorageM3)
    expect(auto.warnings.join()).not.toContain('最大放流量が許容放流量を超えています')
  })

  it('最高水位の判定が容量の判定と一致する', () => {
    for (const waterDepthM of [1, 1.5, 2, 3]) {
      const structure = { ...pond, waterDepthM }
      const r = run('chiba', 'chiba', { areas }, { qa: 0.05, structure }).result!
      const enough = calcPoolVolume(structure) >= r.requiredStorageM3
      expect(r.exact!.highWaterDepthM <= waterDepthM).toBe(enough)
      expect(r.warnings.join().includes('設計水深')).toBe(!enough)
    }
  })

  it('流入量が許容放流量以下なら調節不要とし、許容放流量や池の寸法がなければエラーを返す', () => {
    const r = run('chiba', 'chiba', { areas }, { qa: 5 }).result!
    expect(r.floodStorageM3).toBe(0)
    expect(r.exact!.orifices).toEqual([])
    expect(run('chiba', 'chiba', { areas }, { qa: 0 }).errors.join()).toContain('許容放流量')
    expect(run('chiba', 'chiba', { areas }, { structure: { ...pond, bottomWidthM: 0 } }).errors.join()).toContain('池の寸法')
  })

  it('浸透施設を見込むと洪水調節容量が減り、計画流出量・余水吐・堆砂量は変わらない', () => {
    const infiltration = {
      ...defaultInfiltrationInput(), enabled: true, treated: { impervious: 0.8 }, permeabilityMh: 0.1,
      facilities: [{ ...newFacility('trench'), quantity: 300 }],
    }
    const base = { areas, pondType: 'fill' as const, spillwayWidthM: 5 }
    const a = run('chiba', 'chiba', base, { qa: 0.05 }).result!
    const b = run('chiba', 'chiba', { ...base, infiltration }, { qa: 0.05 }).result!
    expect(b.exact!.infiltration!.floodStorageWithoutM3).toBe(a.floodStorageM3)
    expect(b.floodStorageM3).toBeLessThan(a.floodStorageM3 * 0.9)
    expect(b.exact!.peakInflowM3s).toBeLessThan(a.exact!.peakInflowM3s)
    expect([b.peakFlowM3s, b.spillway, b.sedimentM3]).toEqual([a.peakFlowM3s, a.spillway, a.sedimentM3])

    const s = run('chiba', 'chiba', { ...base, infiltration, storageMethod: 'simplified' }, { qa: 0.05 }).result!
    expect(s.warnings.join()).toContain('簡便式では浸透施設の効果を見込みません')
    const over = run('chiba', 'chiba', { ...base, infiltration: { ...infiltration, treated: { impervious: 3 } } }, { qa: 0.05 })
    expect(over.errors.join()).toContain('超えています')
  })

  it('オンサイト貯留施設を見込むと調整池の洪水調節容量が減り、余水吐・堆砂量は変わらない', () => {
    const base = { areas, pondType: 'fill' as const, spillwayWidthM: 5 }
    const onsite = { ...defaultOnsiteInput(), enabled: true, catchment: { impervious: 0.5 }, storageAreaM2: 3000 }
    const a = run('chiba', 'chiba', base, { qa: 0.05 }).result!
    const b = run('chiba', 'chiba', { ...base, onsite }, { qa: 0.05 }).result!
    const e = b.exact!.onsite!
    expect(e.floodStorageWithoutM3).toBe(a.floodStorageM3)
    expect(e.peakInflowWithoutM3s).toBeCloseTo(a.exact!.peakInflowM3s, 10)
    // 手引 第11条(1): オンサイトの貯留量を差し引いた値は安全側の評価になる
    expect(b.floodStorageM3).toBeLessThan(a.floodStorageM3 - e.design.storageM3 * 0.9)
    expect([b.peakFlowM3s, b.spillway, b.sedimentM3]).toEqual([a.peakFlowM3s, a.spillway, a.sedimentM3])
    expect(b.exact!.routing.maxOutflowM3s).toBeLessThanOrEqual(0.05)

    const missing = run('chiba', 'chiba', { ...base, onsite: { ...onsite, storageAreaM2: 0 } }, { qa: 0.05 }).result!
    expect(missing.floodStorageM3).toBe(a.floodStorageM3)
    expect(missing.warnings.join()).toContain('貯留面積が未入力')
    expect(run('chiba', 'chiba', { ...base, onsite: { ...onsite, catchment: { impervious: 5 } } }, { qa: 0.05 }).errors.join()).toContain('オンサイト貯留施設の集水面積')
    expect(run('chiba', 'chiba', { ...base, onsite, storageMethod: 'simplified' }, { qa: 0.05 }).result!.warnings.join())
      .toContain('簡便式ではオンサイト')
  })

  it('全域をオンサイト貯留施設で受けて許容放流量以下になれば、調整池の洪水調節は不要になる', () => {
    const r = run('chiba', 'chiba', {
      areas, onsite: { ...defaultOnsiteInput(), enabled: true, catchment: areas, storageAreaM2: 15000 },
    }, { qa: 0.05 }).result!
    expect(r.exact!.orifices).toEqual([])
    expect(r.floodStorageM3).toBe(0)
  })

  it('浸透施設は流入先の区域ごとに計算し、オンサイト側の施設はオンサイトを使わなければ見込まない', () => {
    const infiltration = {
      ...defaultInfiltrationInput(), enabled: true, treated: { impervious: 0.2 }, permeabilityMh: 0.1,
      facilities: [{ ...newFacility('trench'), quantity: 100 }, { ...newFacility('pavement'), quantity: 3000, onsite: true }],
    }
    const onsite = { ...defaultOnsiteInput(), enabled: true, catchment: { impervious: 0.5 }, infiltrated: { impervious: 0.4 }, storageAreaM2: 3000 }
    const zones = run('chiba', 'chiba', { areas, infiltration, onsite }, { qa: 0.05 }).result!.exact!.infiltration!.zones
    expect(zones.map((z) => [z.onsite, z.design.treatedHa])).toEqual([[false, 0.2], [true, 0.4]])
    expect(zones[1].design.untreatedHa).toBeCloseTo(0.1, 10)

    const off = run('chiba', 'chiba', { areas, infiltration, onsite: { ...onsite, enabled: false } }, { qa: 0.05 }).result!
    expect(off.exact!.infiltration!.zones).toHaveLength(1)
    expect(off.warnings.join()).toContain('流入先をオンサイト貯留施設とした浸透施設')

    const over = run('chiba', 'chiba', { areas, infiltration, onsite: { ...onsite, infiltrated: { impervious: 0.6 } } }, { qa: 0.05 })
    expect(over.errors.join()).toContain('オンサイト貯留施設の集水区域の浸透処理面積')
  })

  it('流出率の上限を適用した場合、区域別の流出率の加重平均も上限と一致する', () => {
    const r = run('chiba', 'chiba', {
      areas: { impervious: 1.9, pervious: 0.1 }, capRunoff: true,
      infiltration: { ...defaultInfiltrationInput(), enabled: true, treated: { impervious: 1 }, permeabilityMh: 0.1, facilities: [{ ...newFacility('trench'), quantity: 100 }] },
    }, { qa: 0.05 }).result!
    const d = r.exact!.infiltration!.zones[0].design
    expect((d.treatedHa * d.treatedRunoff + d.untreatedHa * d.untreatedRunoff) / 2).toBeCloseTo(0.9, 10)
  })

  it('簡便式も選べる（標準でないことを警告する）。茨城県は従来どおり簡便式', () => {
    const r = run('chiba', 'chiba', { areas, storageMethod: 'simplified' }).result!
    expect(r.exact).toBeNull()
    expect(r.warnings.join()).toContain('厳密計算法')
    expect(run('ibaraki', 'mito', { areas: { developed: 2 } }).result!.exact).toBeNull()
  })
})

it('面積が未入力ならエラーを返す', () => {
  expect(run('ibaraki', 'mito', {}).result).toBeNull()
})

describe('checkGeneral', () => {
  const st: StructureInput = {
    shape: 'trapezoidal', bottomWidthM: 5, poolLengthM: 20, waterDepthM: 2, slopeRatio: 1.5, stages: [], lining: 'concrete', freeboardM: 0.3,
  }
  const { ibaraki, chiba } = GENERAL_STANDARDS

  it('千葉県: 掘込式は 0.3 m で OK、フィルダムは勾配 1:3 未満を NG とする', () => {
    expect(checkGeneral(chiba, 'excavated', st, 0.3).freeboard.status).toBe('ok')
    expect(checkGeneral(chiba, 'excavated', { ...st, freeboardM: 0.29 }, 0.3).freeboard.status).toBe('ng')
    expect(checkGeneral(chiba, 'fill', { ...st, slopeRatio: 2.9 }, 0.9).slope.status).toBe('ng')
    expect(checkGeneral(chiba, 'fill', { ...st, slopeRatio: 3 }, 0.9).slope.status).toBe('ok')
  })

  it('茨城県: 掘込式とコンクリートダムは数値の規定がなく、OK としない', () => {
    expect(checkGeneral(ibaraki, 'excavated', st, 0.3)).toMatchObject({ freeboard: { status: 'none' }, slope: { status: 'none' } })
    expect(checkGeneral(ibaraki, 'concrete', st, 0.3)).toMatchObject({ freeboard: { status: 'unconfirmed' }, slope: { status: 'unconfirmed' } })
  })

  it('茨城県のフィルダム: 勾配を土質で判定する（表-3-4）', () => {
    const slope = (slopeRatio: number, fillMaterial = '') => checkGeneral(ibaraki, 'fill', { ...st, slopeRatio }, 0.3, { fillMaterial }).slope.status
    expect([slope(2.9), slope(3), slope(3.4), slope(3.5)]).toEqual(['ng', 'unconfirmed', 'unconfirmed', 'ok'])
    for (const m of ['gravelly', 'clayLow']) expect([slope(2.9, m), slope(3, m)]).toEqual(['ng', 'ok'])
    for (const m of ['sandy', 'clayHigh']) expect([slope(3.4, m), slope(3.5, m)]).toEqual(['ng', 'ok'])
  })

  it('茨城県のフィルダム: 余裕高は、第21条と手引きの一覧表の大きいほうの越流水深以上', () => {
    const r = run('ibaraki', 'mito', { areas: { developed: 7, undeveloped: 2.45 }, pondType: 'fill', spillwayWidthM: 10 }).result!
    const [article21, guide] = r.spillwayCases.map((c) => c.headM)
    expect(guide).toBeGreaterThan(article21)
    const freeboard = (freeboardM: number) => checkGeneral(ibaraki, 'fill', { ...st, freeboardM }, r.requiredFreeboardM, { spillwayCases: r.spillwayCases }).freeboard
    expect([article21 - 0.001, article21, guide - 0.001, guide].map((h) => freeboard(h).status)).toEqual(['ng', 'ng', 'ng', 'ok'])
    expect(freeboard(guide).note).toContain('大きいほうで判定')
  })
  it('茨城県: 降雨強度式を手入力して第21条の規模が上回れば、そちらで判定する', () => {
    const rainfall = { ...IBARAKI_RAINFALL.regions.mito.coefficients, 200: { a: 4000, n: 2 / 3, b: 5.09 } }
    const r = calcGeneral({
      input: { ...defaultGeneralInput(), areas: { developed: 7 }, pondType: 'fill', spillwayWidthM: 10 }, standard: ibaraki, rainfall,
      returnPeriod: 30, allowableDischargeM3s: 0.2, concentrationTimeMin: 10, structure: st,
    }).result!
    expect(r.spillway).toMatchObject({ returnPeriod: 200, factor: 1.2 })
    expect(r.requiredFreeboardM).toBe(r.spillwayCases[0].headM)
  })
})
