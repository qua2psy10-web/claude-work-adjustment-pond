import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from './App'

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
  const input = screen.getAllByRole('spinbutton')[1] as HTMLInputElement // 許容放流量
  for (const v of ['0', '0.0', '0.05']) {
    change(input, v)
    expect(input.value).toBe(v)
  }
  fireEvent.blur(input)
  expect(input.value).toBe('0.05')
  fireEvent.click(screen.getByText(/④ 放流設備/))
  expect(screen.getByText('0.05 m³/s')).toBeTruthy()
})

it('従来モードも選択した地域の公表式で計算する', () => {
  render(<App />)
  change(screen.getAllByRole('spinbutton')[0], '2') // 流域面積
  change(screen.getByLabelText('降雨強度式の地域'), 'tateno')
  fireEvent.click(screen.getByText(/② 水文計算/))
  // 館野 1/10・30分 77.25 mm/hr: 0.65 × 77.25 × 2 / 360 = 0.279
  expect(screen.getByText('0.279')).toBeTruthy()
})
