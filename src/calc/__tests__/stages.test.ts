import { describe, expect, it } from 'vitest'
import { GENERAL_STANDARDS } from '../../standards/general'
import { prefectureStandards } from '../../standards/ibaraki'
import { defaultState, parseProject, serializeProject } from '../../project'
import type { PoolStage, StructureInput } from '../../types'
import { calcGeneral, checkGeneral, defaultGeneralInput } from '../general'
import { calcPoolArea, calcPoolVolume, calcStructureResult, depthForVolume } from '../structure'
import { parseStageText, poolErrors, stageRows, stageTable, volumeSteps } from '../stages'

const st = (elevation: string, areaM2: number): PoolStage => ({ elevation, areaM2 })
const pond = (stages: PoolStage[], x: Partial<StructureInput> = {}): StructureInput => ({
  shape: 'irregular', bottomWidthM: 0, poolLengthM: 0, waterDepthM: 3, slopeRatio: 1.5, stages, lining: 'concrete', freeboardM: 0.6, ...x,
})
// 手計算: 22.0～23.0 = (800+1000)/2 = 900、23.0～24.5 = (1000+1300)/2×1.5 = 1725、24.5～26.0 = (1300+1700)/2×1.5 = 2250
const sample = [st('22.0', 800), st('23.0', 1000), st('24.5', 1300), st('26.0', 1700)]
const volume = (p: StructureInput, waterDepthM: number) => calcPoolVolume({ ...p, waterDepthM })
const area = (p: StructureInput, waterDepthM: number) => calcPoolArea({ ...p, waterDepthM })

describe('不整形な池の容量', () => {
  it('平均断面法の手計算と一致する', () => {
    const p = pond(sample)
    expect([0, 1, 2.5, 4].map((h) => volume(p, h))).toEqual([0, 900, 2625, 4875])
    // 水深 3 m（標高 25.0）: 面積は 1300 + 400 × 0.5/1.5、容量は 2625 + 平均面積 × 0.5
    const a = 1300 + 400 / 3
    expect(area(p, 3)).toBeCloseTo(a, 8)
    expect(volume(p, 3)).toBeCloseTo(2625 + ((1300 + a) / 2) * 0.5, 8)
  })

  it('台形の池を面積で入力すると、寸法で入力した場合と同じ結果になる', () => {
    const box = pond([], { shape: 'trapezoidal', bottomWidthM: 20, poolLengthM: 60 })
    const p = pond([0, 1, 4].map((h) => st(String(h), (20 + 3 * h) * 60)))
    for (const h of [0.3, 1, 2.7, 4]) {
      expect(volume(p, h)).toBeCloseTo(volume(box, h), 8)
      expect(area(p, h)).toBeCloseTo(area(box, h), 8)
    }
    const run = (structure: StructureInput) => calcGeneral({
      input: { ...defaultGeneralInput(), areas: { impervious: 1.5, pervious: 0.5 } }, standard: GENERAL_STANDARDS.chiba,
      rainfall: prefectureStandards.chiba.rainfall.regions.chiba.coefficients, returnPeriod: 50,
      allowableDischargeM3s: 0.12, concentrationTimeMin: 10, structure,
    }).result!
    const [a, b] = [run(p), run(box)]
    expect(a.requiredStorageM3).toBe(b.requiredStorageM3)
    expect(a.exact!.orifices[0].widthM).toBe(b.exact!.orifices[0].widthM)
    expect(a.exact!.highWaterDepthM).toBeCloseTo(b.exact!.highWaterDepthM, 6)
  })

  it('容量から求めた水深は元に戻る。小段がある場合と、表の上端を超える場合も含む', () => {
    const berm = pond([st('10', 500), st('12', 700), st('12', 900), st('14', 1200)])
    expect(volume(berm, 4)).toBe(1200 + 2100)
    expect(area(berm, 2.001)).toBeGreaterThan(900)
    for (const p of [pond(sample), berm]) for (const h of [0, 0.4, 1, 2, 3.3, 4, 5.5]) {
      expect(depthForVolume(p, volume(p, h))).toBeCloseTo(h, 8)
    }
    expect(volume(pond(sample), 5)).toBe(4875 + 1700)          // 上端の面積のまま鉛直
  })

  it('入力の順序によらず、空の行は除き、0 や負の標高も読む', () => {
    const p = pond([st('1.5', 300), st('', 0), st('－０．５', 100), st('0', 200)])
    expect(stageRows(p).map((r) => [r.elevationM, r.depthM, r.volumeM3])).toEqual([[-0.5, 0, 0], [0, 0.5, 75], [1.5, 2, 450]])
  })

  it('計算表の最下行は設計水位で、累計は実容量と一致する', () => {
    const p = pond(sample), steps = volumeSteps(stageRows(p), 3)
    expect(steps.map((s) => s.elevationM)).toEqual([22, 23, 24.5, 25])
    expect(steps.reduce((s, r) => s + (r.stepM3 ?? 0), 0)).toBeCloseTo(volume(p, 3), 8)
    expect(volumeSteps(stageRows(p), 2.5)).toHaveLength(3)
    const r = calcStructureResult({ ...p, requiredStorageM3: 3308 })
    expect([r.actualVolumeM3, r.isCapacityOk, r.topWidthM]).toEqual([3308, true, null])
    expect(calcStructureResult({ ...p, requiredStorageM3: 3309 }).isCapacityOk).toBe(false)
  })
})

describe('不整形な池の入力の確認', () => {
  const errorOf = (stages: PoolStage[], waterDepthM = 1) => poolErrors(pond(stages, { waterDepthM })).join()
  it('計算できない入力は理由を示す', () => {
    expect(errorOf([])).toContain('2行以上')
    expect(errorOf([st('1', 10), st('1', 20)])).toContain('2行以上')
    expect(errorOf([st('', 10), st('2', 20)])).toContain('1行目の標高が未入力')
    expect(errorOf([st('1', 10), st('2', 0)])).toContain('2行目の水面積が未入力')
    expect(errorOf([st('1m', 10), st('2', 20)])).toContain('読み取れません')
    expect(errorOf([st('1', 30), st('2', 20)])).toContain('小さくなっています')
  })
  it('設計水位が表の最高標高を超えたら計算しない。同じ高さなら計算する', () => {
    expect(errorOf([st('22.1', 100), st('25.3', 200)], 3.2)).toBe('')
    expect(errorOf([st('22.1', 100), st('25.3', 200)], 3.3)).toContain('設計水位（標高 25.40 m）')
  })
  it('厳密計算法では、池の形状の誤りをエラーにする', () => {
    const { errors } = calcGeneral({
      input: { ...defaultGeneralInput(), areas: { impervious: 1 } }, standard: GENERAL_STANDARDS.chiba,
      rainfall: prefectureStandards.chiba.rainfall.regions.chiba.coefficients, returnPeriod: 50,
      allowableDischargeM3s: 0.1, concentrationTimeMin: 10, structure: pond([]),
    })
    expect(errors.join()).toContain('2行以上')
  })
  it('勾配は入力した値で判定し、直壁なら対象外とする', () => {
    const slope = (slopeRatio: number) => checkGeneral(GENERAL_STANDARDS.chiba, 'fill', pond(sample, { slopeRatio }), 0.9).slope.status
    expect([slope(2.9), slope(3), slope(0)]).toEqual(['ng', 'ok', 'unconfirmed'])
  })
})

describe('貼り付けと保存', () => {
  it('Excel の2列を読み、見出しや空の行を除く', () => {
    expect(parseStageText('標高\t面積\r\n22.0\t1,200\r\n\r\n２３．５\t1,500.5\r\n')).toEqual([st('22.0', 1200), st('23.5', 1500.5)])
    expect(stageTable(parseStageText('1\t2\n3\t4')).errors).toEqual([])
  })
  it('案件ファイルに保存し、項目のない以前のファイルは空の表で補う', () => {
    const s = defaultState()
    s.structureInput = pond(sample)
    expect(parseProject(serializeProject(s)).project).toEqual({ state: s, invalid: [], missing: [] })
    const old = JSON.parse(serializeProject(defaultState()))
    delete old.input.structureInput.stages
    expect(parseProject(JSON.stringify(old)).project!.state).toEqual(defaultState())
  })
})
