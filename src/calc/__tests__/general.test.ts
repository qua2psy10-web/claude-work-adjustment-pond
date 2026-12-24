import { describe, it, expect } from 'vitest'
import { calcGeneral, checkGeneral, defaultGeneralInput, type GeneralInput } from '../general'
import { GENERAL_STANDARDS } from '../../standards/general'
import { prefectureStandards } from '../../standards/ibaraki'
import type { StructureInput } from '../../types'

const run = (pref: string, region: string, input: Partial<GeneralInput>, o: { y?: number; qa?: number; tc?: number } = {}) =>
  calcGeneral({
    input: { ...defaultGeneralInput(), ...input }, standard: GENERAL_STANDARDS[pref],
    rainfall: prefectureStandards[pref].rainfall.regions[region].coefficients,
    returnPeriod: o.y ?? GENERAL_STANDARDS[pref].standardReturnPeriod,
    allowableDischargeM3s: o.qa ?? 0.2, concentrationTimeMin: o.tc ?? 10,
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
    expect(run('ibaraki', 'mito', { areas }).result!.warnings).toEqual([])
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

it('面積が未入力ならエラーを返す', () => {
  expect(run('ibaraki', 'mito', {}).result).toBeNull()
})

describe('checkGeneral', () => {
  const st: StructureInput = {
    shape: 'trapezoidal', bottomWidthM: 5, poolLengthM: 20, waterDepthM: 2, slopeRatio: 1.5, lining: 'concrete', freeboardM: 0.3,
  }
  const { ibaraki, chiba } = GENERAL_STANDARDS

  it('千葉県: 掘込式は 0.3 m で OK、フィルダムは勾配 1:3 未満を NG とする', () => {
    expect(checkGeneral(chiba, 'excavated', st, 0.3).freeboard.status).toBe('ok')
    expect(checkGeneral(chiba, 'excavated', { ...st, freeboardM: 0.29 }, 0.3).freeboard.status).toBe('ng')
    expect(checkGeneral(chiba, 'fill', { ...st, slopeRatio: 2.9 }, 0.9).slope.status).toBe('ng')
    expect(checkGeneral(chiba, 'fill', { ...st, slopeRatio: 3 }, 0.9).slope.status).toBe('ok')
  })

  it('茨城県: 原典未確認の項目は基準値を満たしても OK としない', () => {
    expect(checkGeneral(ibaraki, 'excavated', st, 0.3).freeboard.status).toBe('unconfirmed')
    expect(checkGeneral(ibaraki, 'fill', st, 0.9).slope.status).toBe('ng')
    expect(checkGeneral(ibaraki, 'fill', { ...st, slopeRatio: 1.8 }, 0.9).slope.status).toBe('unconfirmed')
  })
})
