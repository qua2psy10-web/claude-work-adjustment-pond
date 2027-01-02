import { describe, expect, it } from 'vitest'
import { calcChannels, newChannel, wettedSection, type ChannelInput } from '../channel'
import { calcForest, defaultForestInput } from '../forest'
import { FOREST_STANDARDS } from '../../standards/forest'
import { TOCHIGI_RAINFALL } from '../../standards/rainfall'
import { defaultState, parseProject, serializeProject } from '../../project'

const ch = (edit: Partial<ChannelInput>): ChannelInput => ({ ...newChannel(), widthM: 1, heightM: 1, slopeInv: 100, roughness: 0.015, basinHa: 50, ...edit })

describe('下流水路の流下能力', () => {
  it('矩形水路の8割水深。手計算と一致する', () => {
    const { survey } = calcChannels([ch({})], 0, 4)
    const p = survey!.points[0]
    // A = 0.8、P = 2.6、R = 0.30769、V = 0.45576 × 0.1 / 0.015 = 3.0384、Q = 2.4307、q = 2.4307 / 0.5
    expect(p.areaM2).toBeCloseTo(0.8, 9)
    expect(p.perimeterM).toBeCloseTo(2.6, 9)
    expect(p.velocityMs).toBeCloseTo(3.038, 2)
    expect(p.capacityM3s).toBeCloseTo(2.431, 2)
    expect(p.specific).toBeCloseTo(p.capacityM3s / 0.5, 9)
  })

  it('台形は側壁の長さを潤辺に入れる', () => {
    const s = wettedSection(ch({ slopeRatio: 0.75, heightM: 1, depthPercent: 80 }))
    expect(s.areaM2).toBeCloseTo((1 + 0.75 * 0.8) * 0.8, 9)
    expect(s.perimeterM).toBeCloseTo(1 + 2 * 0.8 * 1.25, 9)       // 3:4:5
  })

  it('円形管は満管・半管・8割水深で正しい断面になる', () => {
    const pipe = (depthPercent: number) => wettedSection(ch({ shape: 'pipe', widthM: 2, depthPercent }))
    expect(pipe(100).areaM2).toBeCloseTo(Math.PI, 9)
    expect(pipe(100).perimeterM).toBeCloseTo(2 * Math.PI, 9)
    expect(pipe(50).areaM2).toBeCloseTo(Math.PI / 2, 9)
    expect(pipe(80).areaM2 / Math.PI).toBeCloseTo(0.8576, 4)        // 水理公式集の円形管の断面積比
  })

  it('比流量が最小の地点を選び、放流河川の比流量のほうが小さければそちらを使う', () => {
    const list = [ch({ name: 'A', basinHa: 50 }), ch({ name: 'B', basinHa: 200 }), ch({ name: 'C', widthM: 5, basinHa: 300 })]
    const a = calcChannels(list, 0, 4).survey!
    expect(a.governing!.name).toBe('B')
    expect(a.specific).toBeCloseTo(a.points[1].capacityM3s / 2, 9)
    expect(calcChannels(list, 1, 4).survey).toMatchObject({ governing: null, specific: 1 })
    expect(calcChannels(list, 9, 4).survey!.governing!.name).toBe('B')
    expect(calcChannels([], 2.5, 4).survey).toMatchObject({ points: [], specific: 2.5 })
    expect(calcChannels([], 0, 4)).toEqual({ survey: null, errors: [] })
  })

  it.each([
    [{ roughness: 0 }, '粗度係数を入力'], [{ widthM: 0, heightM: 0 }, '底幅・高さを入力'], [{ shape: 'pipe' as const, widthM: 0 }, '内径を入力'],
    [{ shape: 'other' as const }, '流水断面積・潤辺を入力'], [{ depthPercent: 120 }, '100% 以下'], [{ roughness: 15 }, '1 未満'], [{ basinHa: 3 }, '流域面積より小さく'],
  ])('%o は計算しない', (edit, text) => {
    const r = calcChannels([ch(edit)], 0, 4)
    expect(r.survey).toBeNull()
    expect(r.errors[0]).toMatch(text)
  })
})

describe('栃木県の許容放流量', () => {
  const run = (prefecture: string, channels: ChannelInput[], extra = {}) => {
    const input = { ...defaultForestInput(), channels, ...extra }
    input.areas.before.forest = input.areas.during.bare = input.areas.after.bare = 4
    return calcForest(input, TOCHIGI_RAINFALL.regions.utsunomiya.coefficients, 30, FOREST_STANDARDS[prefecture].rules)
  }
  const small = ch({ name: '狭さく部', widthM: 0.5, heightM: 0.5, basinHa: 80 })

  it('最小比流量 × 流域面積で決まり、流下能力と集水面積を直接入力した場合と同じ値になる', () => {
    const r = run('tochigi', [small]).result!
    const { capacityM3s } = r.channels!.points[0]
    expect(r.allowableBasis).toBe('下流の比流量（狭さく部）')
    expect(r.allowableDischargeM3s).toBeCloseTo((capacityM3s * 4) / 80, 12)
    const direct = run('tochigi', [], { downstreamCapacityM3s: capacityM3s, downstreamAreaHa: 80 }).result!
    expect(r.requiredStorageM3).toBe(direct.requiredStorageM3)
    expect(r.warnings.join()).toMatch('3 箇所以上')
    expect(run('tochigi', [small, small, small]).result!.warnings.join()).not.toMatch('3 箇所以上')
  })

  it('入力が足りなければ計算を止める。ほかの県では使わない', () => {
    expect(run('tochigi', [newChannel()])).toMatchObject({ result: null, errors: [expect.stringContaining('水路1')] })
    expect(run('ibaraki', [newChannel()]).result!.channels).toBeNull()
  })

  it('入力を保存し、ない場合は知らせずに補う', () => {
    const state = defaultState()
    state.forestInput.channels = [small, ch({ shape: 'pipe' })]
    state.forestInput.riverSpecific = 3
    expect(parseProject(serializeProject(state)).project).toMatchObject({ invalid: [], missing: [], state: { forestInput: { channels: state.forestInput.channels, riverSpecific: 3 } } })
    const file = JSON.parse(serializeProject(state))
    file.input.forestInput.channels[0].shape = 'x'
    expect(parseProject(JSON.stringify(file)).project!.invalid).toEqual(['林地開発許可基準の条件'])
    delete file.input.forestInput.channels
    delete file.input.forestInput.riverSpecific
    expect(parseProject(JSON.stringify(file)).project).toMatchObject({ invalid: [], missing: [], state: { forestInput: { channels: [], riverSpecific: 0 } } })
  })
})
