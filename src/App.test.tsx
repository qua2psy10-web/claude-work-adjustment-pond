import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from './App'
import { defaultState, serializeProject } from './project'

vi.mock('./components/report/ReportPreview', () => ({ ReportPreview: () => null }))

const change = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })

describe('林地開発許可基準モード', () => {
  it('基準を切り替えて面積を入力すると、許容放流量と必要貯留量が後続タブに反映される', () => {
    render(<App />)
    expect(screen.queryByText('林地開発許可基準の条件')).toBeNull()
    change(screen.getByLabelText('適用基準'), 'forest')
    expect(screen.getByText('開発前の地表状態別面積を入力してください。')).toBeTruthy()

    change(screen.getByLabelText('開発前 林地 面積'), '4')
    expect(screen.getByText(/開発後の面積合計/)).toBeTruthy()
    change(screen.getByLabelText('開発中 裸地 面積'), '4')
    change(screen.getByLabelText('開発後 草地 面積'), '4')
    // 水戸 1/30: 0.5 × 172.63 × 4 / 360 = 0.959
    expect(screen.getByText('0.959 m³/s')).toBeTruthy()

    fireEvent.click(screen.getByText(/② 水文計算/))
    expect(screen.getByText('設計堆砂量')).toBeTruthy()
    fireEvent.click(screen.getByText(/④ 放流設備/))
    expect(screen.getAllByText('0.959 m³/s').length).toBeGreaterThan(0)
  })

  it('下流の地点を追加すると、n 年確率の許容放流量と放流量を判定する', () => {
    render(<App />)
    change(screen.getByLabelText('適用基準'), 'forest')
    change(screen.getByLabelText('開発前 林地 面積'), '4')
    change(screen.getByLabelText('開発中 裸地 面積'), '4')
    change(screen.getByLabelText('開発後 草地 面積'), '4')
    fireEvent.click(screen.getByText('＋ 下流の地点を追加'))
    expect(screen.getByText(/地点1: 集水面積.*未入力/)).toBeTruthy()
    change(screen.getByLabelText('地点1 集水面積 (ha)'), '60')
    change(screen.getByLabelText('地点1 開発前流出係数'), '0.5')
    change(screen.getByLabelText('地点1 洪水到達時間 (分)'), '30')
    change(screen.getByLabelText('地点1 流下能力 (m³/s)'), '7')
    // 水戸、到達時間30分、a × f0 = 2: 1/30 は 1402/(30^(2/3)+3.48) = 106.7 → 0.593、1/10 は 1765/(30^0.75+8.22) = 83.9 → 0.466
    expect(screen.getByText('0.593 m³/s')).toBeTruthy()
    expect(screen.getByText('0.466 m³/s')).toBeTruthy()
    expect(screen.getByText('選定（影響を最も強く受ける地点）')).toBeTruthy()

    fireEvent.click(screen.getByText(/④ 放流設備/))
    expect(screen.getByText('確率年ごとの判定（水害の防止）')).toBeTruthy()
    expect(screen.getByText('1/10')).toBeTruthy()
  })

  it('都道府県を変えると降雨強度式の地域も切り替わる', () => {
    render(<App />)
    change(screen.getByLabelText('適用基準'), 'forest')
    change(screen.getByDisplayValue('茨城県'), 'chiba')
    const region = screen.getByLabelText('降雨強度式の地域') as HTMLSelectElement
    expect(region.value).toBe('chiba')
    expect(region.options.length).toBe(7)
  })
})

it('小数を1文字ずつ入力しても値が崩れない（0.05 が 5 にならない）', () => {
  render(<App />)
  const input = screen.getByLabelText(/^許容放流量/) as HTMLInputElement
  change(screen.getByLabelText(/^開発する土地の面積/), '2')
  for (const v of ['0', '0.0', '0.05']) {
    change(input, v)
    expect(input.value).toBe(v)
  }
  fireEvent.blur(input)
  expect(input.value).toBe('0.05')
  fireEvent.click(screen.getByText(/④ 放流設備/))
  expect(screen.getAllByText('0.05 m³/s').length).toBeGreaterThan(0)
})

describe('従来モード', () => {
  const period = () => (screen.getByLabelText(/^計画確率年/) as HTMLSelectElement).value

  it('県の標準の流出係数・確率年・堆砂量で計算し、後続タブに反映する', () => {
    render(<App />)
    expect(period()).toBe('30')
    change(screen.getByLabelText(/^開発する土地の面積/), '2')
    change(screen.getByLabelText(/^許容放流量/), '0.2')
    // 洪水調節容量 995 + 堆砂量 2 × 1.5 × 10 = 30
    expect(screen.getByText('1,025 m³')).toBeTruthy()
    fireEvent.click(screen.getByText(/② 水文計算/))
    expect(screen.getByText('0.850')).toBeTruthy()
    expect(screen.getByText('設計堆砂量')).toBeTruthy()
  })

  it('都道府県・適用基準を変えると確率年と面積の区分が切り替わる', () => {
    render(<App />)
    change(screen.getByDisplayValue('茨城県'), 'chiba')
    expect(period()).toBe('50')
    expect(screen.getByLabelText(/^不浸透域の面積/)).toBeTruthy()
    change(screen.getByLabelText('適用基準'), 'forest')
    expect(period()).toBe('30')
    change(screen.getByLabelText('適用基準'), 'general')
    expect(period()).toBe('50')
  })

  it('千葉県のフィルダムは余裕高と勾配の不足を警告し、茨城県の掘込式は規定なしと表示する', () => {
    render(<App />)
    change(screen.getByLabelText(/^開発する土地の面積/), '2')
    fireEvent.click(screen.getByText(/③ 構造設計/))
    expect(screen.getAllByText('規定なし').length).toBe(2)
    fireEvent.click(screen.getByText(/① 基本条件/))
    change(screen.getByDisplayValue('茨城県'), 'chiba')
    change(screen.getByLabelText(/^不浸透域の面積/), '2')
    change(screen.getByLabelText(/^許容放流量/), '0.05')
    change(screen.getByLabelText('調整池の形式'), 'fill')
    fireEvent.click(screen.getByText(/③ 構造設計/))
    expect(screen.getAllByText('基準を満たしていません').length).toBe(2)
  })
  it('千葉県は厳密計算法で計算し、オリフィスを変えると必要貯留量と判定が変わる', () => {
    render(<App />)
    change(screen.getByDisplayValue('茨城県'), 'chiba')
    change(screen.getByLabelText(/^不浸透域の面積/), '1')
    expect(screen.getByText(/厳密計算法では許容放流量が必要です/)).toBeTruthy()
    change(screen.getByLabelText(/^許容放流量/), '0.05')
    expect(screen.getByText(/自動設定/)).toBeTruthy()
    fireEvent.click(screen.getByText(/④ 放流設備/))
    expect(screen.getByText('✓ 放流量 OK')).toBeTruthy()
    change(screen.getByLabelText(/^オリフィスの幅/), '0.3')
    change(screen.getByLabelText(/^オリフィスの高さ/), '0.3')
    expect(screen.getByText('✗ 放流量超過')).toBeTruthy()
    fireEvent.click(screen.getByText(/① 基本条件/))
    change(screen.getByLabelText(/^洪水調節容量の計算方法/), 'simplified')
    fireEvent.click(screen.getByText(/④ 放流設備/))
    expect(screen.queryByText(/厳密計算法/)).toBeNull()
  })
  it('円形オリフィスと2段目を入力でき、段を削除すると元に戻る', () => {
    render(<App />)
    change(screen.getByDisplayValue('茨城県'), 'chiba')
    change(screen.getByLabelText(/^不浸透域の面積/), '1')
    change(screen.getByLabelText(/^許容放流量/), '0.05')
    fireEvent.click(screen.getByText(/④ 放流設備/))
    change(screen.getByLabelText('オリフィスの形状'), 'circle')
    expect(screen.queryByLabelText(/^オリフィスの幅/)).toBeNull()
    const auto = screen.getByText(/^φ0\.\d{3} m × 1 個$/).textContent!
    expect(screen.getByText(/手引には円形の式がないため/)).toBeTruthy()
    fireEvent.click(screen.getByText('＋ 上の段のオリフィスを追加'))
    expect(screen.getByText(/2段目は、敷高か寸法が未入力/)).toBeTruthy()
    change(screen.getByLabelText('2段目 敷高（池底から）(m)'), '1')
    change(screen.getByLabelText('2段目 幅 b (m)'), '0.05')
    change(screen.getByLabelText('2段目 高さ d (m)'), '0.05')
    expect(screen.getByText('0.050 × 0.050 m × 1 個')).toBeTruthy()
    expect(screen.getByText('✓ 放流量 OK')).toBeTruthy()
    expect(screen.queryByText(auto)).toBeNull()
    fireEvent.click(screen.getByLabelText('2段目 削除'))
    expect(screen.getByText(auto)).toBeTruthy()
  })
  it('短い確率年の許容放流量を追加すると、すべての確率年で判定する', () => {
    render(<App />)
    expect(screen.queryByText('＋ 確率年を追加')).toBeNull()
    change(screen.getByDisplayValue('茨城県'), 'chiba')
    change(screen.getByLabelText(/^不浸透域の面積/), '1')
    change(screen.getByLabelText(/^許容放流量/), '0.05')
    fireEvent.click(screen.getByText('＋ 確率年を追加'))
    expect((screen.getByLabelText('追加1 確率年') as HTMLSelectElement).value).toBe('30')
    expect(screen.getByText(/1\/30 年確率の許容放流量が未入力/)).toBeTruthy()
    change(screen.getByLabelText('追加1 確率年'), '10')
    change(screen.getByLabelText('追加1 許容放流量'), '0.03')
    expect(screen.getByText(/^確率年ごとの放流量/).textContent).toBe('確率年ごとの放流量: 1/50 年 OK、1/10 年 OK')

    fireEvent.click(screen.getByText(/④ 放流設備/))
    expect(screen.getByText('確率年ごとの判定')).toBeTruthy()
    expect(screen.getByText('✓ 放流量 OK')).toBeTruthy()
    change(screen.getByLabelText(/^オリフィスの幅/), '0.14')
    change(screen.getByLabelText(/^オリフィスの高さ/), '0.14')
    expect(screen.getByText('✗ 放流量超過')).toBeTruthy()

    fireEvent.click(screen.getByText(/① 基本条件/))
    fireEvent.click(screen.getByLabelText('追加1 削除'))
    expect(screen.queryByText(/^確率年ごとの放流量/)).toBeNull()
  })
  it('浸透施設を入力すると洪水調節容量が減る', () => {
    render(<App />)
    change(screen.getByDisplayValue('茨城県'), 'chiba')
    change(screen.getByLabelText(/^不浸透域の面積/), '1')
    change(screen.getByLabelText(/^許容放流量/), '0.05')
    fireEvent.click(screen.getByLabelText(/^浸透施設の効果を見込む/))
    expect(screen.getByText(/未入力のため、浸透施設の効果を見込んでいません/)).toBeTruthy()
    change(screen.getByLabelText('浸透処理面積のうち不浸透域 (ha)'), '0.5')
    change(screen.getByLabelText(/^飽和透水係数/), '0.1')
    change(screen.getByLabelText('2行目 数量'), '200')
    expect(screen.getByText(/浸透施設の効果: 洪水調節容量/)).toBeTruthy()
    expect(screen.getByText('0.2953')).toBeTruthy()
    fireEvent.click(screen.getByText('＋ 施設を追加'))
    expect(screen.getByLabelText('4行目 数量')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('4行目 削除'))
    expect(screen.queryByLabelText('4行目 数量')).toBeNull()
  })
  it('オンサイト貯留施設を入力すると洪水調節容量が減り、浸透施設の流入先を選べる', () => {
    render(<App />)
    change(screen.getByDisplayValue('茨城県'), 'chiba')
    change(screen.getByLabelText(/^不浸透域の面積/), '1')
    change(screen.getByLabelText(/^許容放流量/), '0.05')
    fireEvent.click(screen.getByLabelText(/オンサイト貯留施設の効果を見込む/))
    expect(screen.getByText(/未入力のため、オンサイト貯留施設の効果を見込んでいません/)).toBeTruthy()
    change(screen.getByLabelText('集水面積のうち不浸透域 (ha)'), '0.4')
    change(screen.getByLabelText(/^貯留面積/), '3000')
    expect(screen.getByText(/オンサイト貯留施設の効果: 洪水調節容量/)).toBeTruthy()
    expect(screen.queryByLabelText('1行目 流入先')).toBeNull()

    fireEvent.click(screen.getByLabelText(/^浸透施設の効果を見込む/))
    change(screen.getByLabelText('集水面積のうち浸透処理する不浸透域 (ha)'), '0.3')
    change(screen.getByLabelText(/^飽和透水係数/), '0.1')
    change(screen.getByLabelText('3行目 流入先'), 'onsite')
    change(screen.getByLabelText('3行目 数量'), '2000')
    expect(screen.getByText(/浸透施設の効果: 洪水調節容量/)).toBeTruthy()
  })
})

it('砕石空隙貯留浸透施設を入力すると洪水調節容量が減り、集水面積の重複はエラーになる', () => {
  render(<App />)
  change(screen.getByDisplayValue('茨城県'), 'chiba')
  change(screen.getByLabelText(/^不浸透域の面積/), '1')
  change(screen.getByLabelText(/^許容放流量/), '0.05')
  fireEvent.click(screen.getByLabelText(/砕石空隙貯留浸透施設の効果を見込む/))
  expect(screen.getByText(/未入力のため、砕石空隙貯留浸透施設の効果を見込んでいません/)).toBeTruthy()
  change(screen.getByLabelText('砕石空隙貯留の集水面積のうち不浸透域 (ha)'), '0.4')
  change(screen.getByLabelText('砕石部の設置面積 (m²)'), '1500')
  change(screen.getByLabelText(/^砕石部の飽和透水係数/), '0.1')
  const effect = () => screen.getByText(/砕石空隙貯留浸透施設の効果: 洪水調節容量/).textContent!
  const [before, after] = effect().match(/[\d,]+(?= m³)/g)!.map((x) => Number(x.replace(',', '')))
  expect(after).toBeLessThan(before)
  change(screen.getByLabelText('オリフィス付き排水人孔'), 'yes')
  expect(screen.getByLabelText(/^砕石部の許容放流量/)).toBeTruthy()

  fireEvent.click(screen.getByLabelText(/オンサイト貯留施設の効果を見込む/))
  change(screen.getByLabelText('集水面積のうち不浸透域 (ha)'), '0.7')
  change(screen.getByLabelText(/^貯留面積/), '3000')
  expect(screen.getByText(/集水面積（不浸透域）の合計が不浸透域の面積を超えています/)).toBeTruthy()
})

it('放流管の口径を計算する。茨城県は開発面積 5ha 以上で最小管径も判定する', () => {
  render(<App />)
  change(screen.getByLabelText(/^開発する土地の面積/), '5')
  change(screen.getByLabelText(/^許容放流量/), '0.1')
  fireEvent.click(screen.getByText(/④ 放流設備/))
  change(screen.getByLabelText(/^管の勾配/), '100')
  expect(screen.getByText('φ600 mm')).toBeTruthy()
  change(screen.getByLabelText(/^管長/), '50')
  expect(screen.getByText('φ1000 mm')).toBeTruthy()
  change(screen.getByLabelText(/^採用する内径/), '600')
  expect(screen.getByText('✗ 放流管の口径不足')).toBeTruthy()
  change(screen.getByLabelText(/^採用する内径/), '')
  change(screen.getByLabelText(/^管の勾配/), '')
  fireEvent.click(screen.getByText(/① 基本条件/))
  change(screen.getByDisplayValue('茨城県'), 'chiba')
  change(screen.getByLabelText(/^不浸透域の面積/), '1')
  change(screen.getByLabelText(/^許容放流量/), '0.236')
  fireEvent.click(screen.getByText(/④ 放流設備/))
  expect(screen.getByText('管の勾配を入力すると計算されます')).toBeTruthy()
  change(screen.getByLabelText(/^管の勾配/), '330')
  expect(screen.getByText('φ600 mm')).toBeTruthy()
  change(screen.getByLabelText(/^採用する内径/), '500')
  expect(screen.getByText('✗ 放流管の口径不足')).toBeTruthy()
})

describe('保存と読み込み', () => {
  const area = () => (screen.getByLabelText(/^開発する土地の面積/) as HTMLInputElement).value
  const open = (text: string) => fireEvent.change(screen.getByLabelText('案件ファイル'), {
    target: { files: [new File([text], '案件.json', { type: 'application/json' })] },
  })

  it('開き直すと前回の入力を復元し、新規にしても元に戻せる', () => {
    const { unmount } = render(<App />)
    expect(screen.queryByRole('status')).toBeNull()
    change(screen.getByLabelText(/^開発する土地の面積/), '2')
    unmount()

    render(<App />)
    expect(screen.getByRole('status').textContent).toContain('前回の入力を復元しました')
    expect(area()).toBe('2')
    fireEvent.click(screen.getByText('新規'))
    expect(area()).toBe('')
    fireEvent.click(screen.getByText('元に戻す'))
    expect(area()).toBe('2')
  })

  it('案件ファイルを開く。開けないファイルでは今の入力を変えない', async () => {
    render(<App />)
    change(screen.getByLabelText(/^開発する土地の面積/), '2')
    open('こわれたファイル')
    await screen.findByText(/「案件.json」を開けませんでした/)
    expect(area()).toBe('2')

    const state = defaultState()
    state.generalInput.areas = { developed: 5 }
    open(serializeProject(state))
    await screen.findByText(/「案件.json」を開きました/)
    expect(area()).toBe('5')
    fireEvent.click(screen.getByText('元に戻す'))
    expect(area()).toBe('2')
  })
})

describe('千葉県の様式', () => {
  it('千葉県の防災調整池でだけタブが出て、入力した内容が残り、空欄になる項目を示す', () => {
    render(<App />)
    expect(screen.queryByText(/⑥ 県の様式/)).toBeNull()
    change(screen.getByDisplayValue('茨城県'), 'chiba')
    change(screen.getByLabelText(/^不浸透域の面積/), '1')
    change(screen.getByLabelText(/^許容放流量/), '0.025')
    fireEvent.click(screen.getByText(/⑥ 県の様式/))
    expect(screen.getByText(/^様式-1: .*開発事業者名/)).toBeTruthy()
    change(screen.getByLabelText('開発事業者名'), '架空建設')
    expect(screen.queryByText(/^様式-1: .*開発事業者名/)).toBeNull()
    expect(screen.queryByText(/様式-3/, { selector: 'p.text-gray-700' })).toBeNull()
    change(screen.getByLabelText(/^許容放流比流量の考え方/), 'capacity')
    expect(screen.getByText(/^作成する様式: .*様式-3/)).toBeTruthy()
    fireEvent.click(screen.getByLabelText('土地利用1 削除'))
    expect(screen.getAllByLabelText(/^土地利用\d 面積/)).toHaveLength(3)

    fireEvent.click(screen.getByText(/① 基本条件/))
    fireEvent.click(screen.getByText(/⑥ 県の様式/))
    expect((screen.getByLabelText('開発事業者名') as HTMLInputElement).value).toBe('架空建設')
  })
})

it('構造設計と放流設備の画面に図面を表示する', () => {
  render(<App />)
  change(screen.getByDisplayValue('茨城県'), 'chiba')
  change(screen.getByLabelText(/^不浸透域の面積/), '1')
  change(screen.getByLabelText(/^許容放流量/), '0.05')
  fireEvent.click(screen.getByText(/③ 構造設計/))
  expect(screen.getByRole('img', { name: '平面図' })).toBeTruthy()
  fireEvent.click(screen.getByText(/④ 放流設備/))
  expect(screen.getByRole('img', { name: '正面図（池側から見る）' })).toBeTruthy()
  expect(screen.getByText('壁厚・底版厚 0.30 m（仮）')).toBeTruthy()
  change(screen.getByLabelText('壁厚・底版厚 (m)'), '0.25')
  expect(screen.getByText('壁厚・底版厚 0.25 m')).toBeTruthy()
  change(screen.getByLabelText(/^管の勾配/), '330')
  change(screen.getByLabelText('放流管の管底高（ますの位置）'), 'below')
  change(screen.getByLabelText('池底と管底の高低差 (m)'), '0.6')
  expect(screen.getByText('ますの位置の管底高 -0.60 m')).toBeTruthy()
})

it('雨水排水計画その1を選ぶと、区域の選択から様式-4 まで進める', () => {
  render(<App />)
  change(screen.getByDisplayValue('茨城県'), 'chiba')
  change(screen.getByLabelText(/^不浸透域の面積/), '1')
  change(screen.getByLabelText(/^洪水調節容量の計算方法/), 'plan1')
  expect(screen.getByText(/区域（1ha当たりの必要洪水調節容量）を選択してください/)).toBeTruthy()
  change(screen.getByLabelText(/^1ha当たりの必要洪水調節容量/), '1450')
  expect(screen.queryByLabelText(/^許容放流量/)).toBeNull()
  expect(screen.getByText('0.025')).toBeTruthy()
  fireEvent.click(screen.getByText(/④ 放流設備/))
  expect(screen.getByText('✓ 放流量 OK')).toBeTruthy()
  fireEvent.click(screen.getByText(/⑥ 県の様式/))
  expect(screen.getByText(/^作成する様式: .*様式-4、様式-5\(2\)/)).toBeTruthy()
  expect(screen.queryByLabelText(/^許容放流比流量の考え方/)).toBeNull()
})

describe('孔径が小さすぎて池の容量が足りなくなる場合', () => {
  const openState = async (edit: (s: ReturnType<typeof defaultState>) => void) => {
    const state = defaultState()
    state.dischargeInput.type = 'orifice'
    edit(state)
    render(<App />)
    fireEvent.change(screen.getByLabelText('案件ファイル'), {
      target: { files: [new File([serializeProject(state)], '案件.json', { type: 'application/json' })] },
    })
    await screen.findByText(/「案件.json」を開きました/)
    fireEvent.click(screen.getByText(/④ 放流設備/))
  }
  const diameter = () => screen.getByText('孔径 (m)').parentElement!.querySelector('input')!

  it('防災調整池の簡便式で、水位超過とし、使える孔径の範囲を示す', async () => {
    await openState((s) => {
      s.basic.allowableDischargeM3s = 0.2
      s.generalInput.areas = { developed: 2 }
      s.structureInput = { ...s.structureInput, bottomWidthM: 20, poolLengthM: 30, waterDepthM: 2, slopeRatio: 1.5 }
      s.dischargeInput.orificeDiameterM = 0.25
    })
    expect(screen.getByText('✓ 放流量 OK')).toBeTruthy()
    change(diameter(), '0.1')
    expect(screen.getByText('✗ 水位超過')).toBeTruthy()
    expect(screen.getByText(/使える孔径の範囲/)).toBeTruthy()
    change(diameter(), '0.4')
    expect(screen.getByText('✗ 放流量超過')).toBeTruthy()
  })

  it('個数を消して打ち直せる', async () => {
    await openState(() => {})
    const count = screen.getByLabelText('個数') as HTMLInputElement
    change(count, '')
    expect(count.value).toBe('')
    change(count, '2')
    expect(count.value).toBe('2')
  })

  it('設計水深が 0 のときは、放流設備を判定しない', async () => {
    await openState((s) => {
      s.basic.allowableDischargeM3s = 0.2
      s.generalInput.areas = { developed: 2 }
      s.structureInput = { ...s.structureInput, bottomWidthM: 20, poolLengthM: 30, waterDepthM: 0 }
    })
    expect(screen.queryByText('✓ 放流量 OK')).toBeNull()
    expect(screen.getByText(/設計水深など/)).toBeTruthy()
  })

  it('到達時間を消して打ち直せて、範囲外なら計算しない', async () => {
    await openState((s) => { s.generalInput.areas = { developed: 2 } })
    fireEvent.click(screen.getByText(/② 水文計算/))
    const tc = screen.getByLabelText('到達時間 (分)') as HTMLInputElement
    change(tc, '')
    expect(tc.value).toBe('')
    expect(screen.getByText(/1～360 分の範囲/)).toBeTruthy()
    expect(screen.queryByText('必要貯留量 V')).toBeNull()
    change(tc, '15')
    expect(tc.value).toBe('15')
    expect(screen.getByText('必要貯留量 V')).toBeTruthy()
    change(tc, '3015')
    expect(screen.queryByText('必要貯留量 V')).toBeNull()
  })

  it('下流の地点がない林地開発で、水位超過とする', async () => {
    await openState((s) => {
      s.basic = { ...s.basic, basis: 'forest', prefecture: 'chiba', rainfallRegion: 'chiba', returnPeriodYears: 30 }
      s.forestInput.areas.before.forest = 4
      s.forestInput.areas.during.bare = 4
      s.forestInput.areas.after.bare = 4
      s.structureInput = { ...s.structureInput, bottomWidthM: 25, poolLengthM: 60, waterDepthM: 3, slopeRatio: 1.5 }
      s.dischargeInput.orificeDiameterM = 0.4
    })
    expect(screen.getByText('✓ 放流量 OK')).toBeTruthy()
    change(diameter(), '0.15')
    expect(screen.getByText('✗ 水位超過')).toBeTruthy()
  })
})

describe('不整形な池', () => {
  it('標高ごとの面積を入力・貼り付けると、容量を計算する', () => {
    render(<App />)
    change(screen.getByLabelText(/^許容放流量/), '0.05')
    change(screen.getByLabelText(/^開発する土地の面積/), '1')
    fireEvent.click(screen.getByText(/③ 構造設計/))
    change(screen.getByDisplayValue('台形'), 'irregular')
    expect(screen.getByText(/2行以上入力してください/)).toBeTruthy()
    expect(screen.queryByText(/容量 OK|容量不足/)).toBeNull()

    change(screen.getByLabelText('標高 1行目'), '22')
    change(screen.getByLabelText('水面積 1行目'), '800')
    change(screen.getByLabelText('標高 2行目'), '24')
    change(screen.getByLabelText('水面積 2行目'), '1000')
    expect(screen.getAllByText('1,800 m³').length).toBeGreaterThan(0)          // 設計水深 2 m
    expect(screen.getByText('模式断面図')).toBeTruthy()

    fireEvent.paste(screen.getByLabelText('標高 1行目'), { clipboardData: { getData: () => '標高\t面積\n10\t1,000\n11\t1,200\n13\t1,600' } })
    expect((screen.getByLabelText('標高 3行目') as HTMLInputElement).value).toBe('13')
    expect(screen.getAllByText('2,400 m³').length).toBeGreaterThan(0)          // 1100 + (1200 + 1400) / 2
    const long = Array.from({ length: 21 }, (_, i) => `${i}\t${100 + i}`).join('\n')
    fireEvent.paste(screen.getByLabelText('標高 1行目'), { clipboardData: { getData: () => long } })
    expect(screen.getByText(/21行あり.*取り込んでいません/)).toBeTruthy()
    expect((screen.getByLabelText('標高 3行目') as HTMLInputElement).value).toBe('13')
    fireEvent.click(screen.getByLabelText('3行目を削除'))
    expect(screen.getByText(/設計水位（標高 12.00 m）が/)).toBeTruthy()
  })
})

it('使い方の説明書を別の画面で開くリンクがある', () => {
  render(<App />)
  const link = screen.getByText('使い方') as HTMLAnchorElement
  expect(link.getAttribute('href')).toMatch(/manual\.pdf$/)
  expect(link.target).toBe('_blank')
})

it('茨城県で第10条を選ぶと、2段のオリフィスを自動で決め、確率年ごとに判定する', async () => {
  render(<App />)
  const state = defaultState()
  state.hydrologyInput.concentrationTimeMin = 10
  Object.assign(state.structureInput, { shape: 'trapezoidal', bottomWidthM: 50, poolLengthM: 80, waterDepthM: 3, slopeRatio: 2 })
  fireEvent.change(screen.getByLabelText('案件ファイル'), { target: { files: [new File([serializeProject(state)], 'a.json')] } })
  await screen.findByText(/を開きました/)
  change(screen.getByLabelText(/^開発する土地の面積/), '10')
  change(screen.getByLabelText('許容放流量 (m³/s)'), '0.2')
  change(screen.getByLabelText(/^洪水調節容量の計算方法/), 'article10')
  expect(screen.getByLabelText('下流の流過能力 Qc (m³/s)')).toBeTruthy()
  expect(screen.getByText(/開発前の到達時間: /)).toBeTruthy()
  change(screen.getByLabelText(/^開発前の洪水到達時間/), '30')
  expect(screen.getByText(/^1\/30年: 1\.779 m³\/s 以下/)).toBeTruthy()
  fireEvent.click(screen.getAllByText(/放流設備/)[0])
  expect(screen.getByText('✓ 放流量 OK')).toBeTruthy()
  expect(screen.getByText('間の確率年の確認')).toBeTruthy()
  expect((screen.getByLabelText('2段目 敷高（池底から）(m)') as HTMLInputElement).value).toBe('')
})

it('栃木県は林地開発許可だけを選べ、県の条件に切り替わる', () => {
  render(<App />)
  change(screen.getByDisplayValue('茨城県'), 'tochigi')
  expect((screen.getByLabelText('適用基準') as HTMLSelectElement).value).toBe('forest')
  expect((screen.getByText('防災調整池（対応していません）') as HTMLOptionElement).disabled).toBe(true)
  expect(screen.getByText(/栃木県は林地開発許可だけに対応/)).toBeTruthy()
  const period = screen.getByLabelText(/^計画確率年/) as HTMLSelectElement
  expect([...period.options].map((o) => o.value)).toEqual(['30'])
  expect(screen.queryByText('下流地点の開発前流出係数')).toBeNull()
  change(screen.getByLabelText('降雨強度式の地域'), 'shioya')
  expect(screen.getByText(/塩谷町が載っていない/)).toBeTruthy()

  change(screen.getByDisplayValue('栃木県'), 'chiba')
  change(period, '50')
  change(screen.getByDisplayValue('千葉県'), 'tochigi')
  expect((screen.getByLabelText(/^計画確率年/) as HTMLSelectElement).value).toBe('30')
  change(screen.getByDisplayValue('栃木県'), 'ibaraki')
  change(screen.getByLabelText('適用基準'), 'general')
  expect(screen.getByLabelText(/^開発する土地の面積/)).toBeTruthy()
})

it('降雨強度式を手入力すると確率年に加わり、地域を変えると使わない', () => {
  render(<App />)
  change(screen.getByDisplayValue('茨城県'), 'tochigi')
  fireEvent.click(screen.getByText(/降雨強度式を手入力する/))
  const period = () => screen.getByLabelText(/^計画確率年/) as HTMLSelectElement
  const years = () => [...period().options].map((o) => o.value)
  expect(years()).toEqual(['30'])
  change(screen.getByLabelText('手入力の式1 確率年'), '50')
  change(screen.getByLabelText('手入力の式1 a'), '9000')
  change(screen.getByLabelText('手入力の式1 n'), '1')
  expect(screen.getByText(/小さすぎ|確認用の降雨強度/)).toBeTruthy()
  change(screen.getByLabelText('手入力の式1 b'), '-0.3')
  expect((screen.getByLabelText('手入力の式1 b') as HTMLInputElement).value).toBe('-0.3')
  expect(screen.getByText(/小さすぎ/)).toBeTruthy()
  change(screen.getByLabelText('手入力の式1 b'), '40')
  expect(years()).toEqual(['30', '50'])
  change(period(), '50')
  change(screen.getByLabelText('手入力の式1 a'), '')
  expect(period().selectedOptions[0].textContent).toBe('50年（降雨強度式がありません）')
  change(screen.getByLabelText('手入力の式1 a'), '9000')
  expect(period().value).toBe('50')

  change(screen.getByLabelText('降雨強度式の地域'), 'shioya')
  expect(period().value).toBe('30')
  expect(screen.getByText(/この地域では使っていません/)).toBeTruthy()
  fireEvent.click(screen.getByText('この地域で使う'))
  expect(years()).toEqual(['30', '50'])
  fireEvent.click(screen.getByLabelText('手入力の式1 削除'))
  expect(screen.getByText(/降雨強度式を手入力する/)).toBeTruthy()
})

it('栃木県では、調整池計画諸元一覧表の画面が加わる', () => {
  render(<App />)
  expect(screen.queryByText(/⑥ 県の様式/)).toBeNull()
  change(screen.getByDisplayValue('茨城県'), 'tochigi')
  fireEvent.click(screen.getByText(/⑥ 県の様式/))
  expect(screen.getByText(/調整池計画諸元一覧表）$/)).toBeTruthy()
  expect((screen.getByText('様式PDFをダウンロード') as HTMLButtonElement).disabled).toBe(true)
  change(screen.getByLabelText('調整池の名称'), '1号調整池')
  expect((screen.getByLabelText('調整池の名称') as HTMLInputElement).value).toBe('1号調整池')
})

it('栃木県では、下流水路の断面から流下能力と比流量を計算する', () => {
  render(<App />)
  expect(screen.queryByText(/流下能力計算表/)).toBeNull()
  change(screen.getByDisplayValue('茨城県'), 'tochigi')
  change(screen.getByLabelText('開発前 林地 面積'), '4')
  change(screen.getByLabelText('開発中 裸地 面積'), '4')
  change(screen.getByLabelText('開発後 裸地 面積'), '4')
  fireEvent.click(screen.getByText('＋ 調査地点を追加'))
  expect(screen.getByText(/水路1: 底幅・高さ・水路の勾配・粗度係数・集水区域面積を入力/)).toBeTruthy()
  for (const [label, v] of [['底幅 (m)', '1'], ['高さ (m)', '1'], ['水路の勾配 1/n の n', '100'], ['粗度係数', '0.015'], ['集水区域面積 (ha)', '100']]) {
    change(screen.getByLabelText(`水路1 ${label}`), v)
  }
  expect(screen.getByText(/流下能力 2.43\d m³\/s、比流量 2.43\d m³\/s\/km²/)).toBeTruthy()
  expect(screen.getByText(/（下流の比流量（水路1）による）/)).toBeTruthy()
  fireEvent.click(screen.getByLabelText('水路1 削除'))
  expect(screen.getByText(/（開発前ピーク流量による）/)).toBeTruthy()
})
