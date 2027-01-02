import type { BasicConditions } from '../types'
import { FOREST_STANDARDS } from './forest'
import { prefectureStandards } from './ibaraki'
import type { RainfallCoefficients, RainfallRegion } from './rainfall'

// 手入力の降雨強度式。県の資料に式がない確率年や、市町が独自の式を定めている場合に使う。
// 県の式がある確率年では、手入力の式を優先する

export interface CustomRainfallRow extends RainfallCoefficients { returnPeriodYears: number }

export interface CustomRainfall {
  regionKey: string               // 入力したときの県と地域。違う地域では使わない
  source: string
  rows: CustomRainfallRow[]
}

export const MAX_CUSTOM_ROWS = 8
const MAX_YEARS = 1000
const MAX_PLAN_YEARS = 100        // これより長い確率年は余水吐だけに使う

export const newCustomRow = (): CustomRainfallRow => ({ returnPeriodYears: 0, a: 0, n: 0, b: 0 })
export const defaultCustomRainfall = (): CustomRainfall => ({ regionKey: '', source: '', rows: [] })
export const regionKeyOf = (b: Pick<BasicConditions, 'prefecture' | 'rainfallRegion'>) => `${b.prefecture}/${b.rainfallRegion}`

const intensity = (t: number, { a, b, n }: RainfallCoefficients) => a / (Math.pow(t, n) + b)

// 行が使えない理由。使える行は null
export function customRowError(rows: CustomRainfallRow[], i: number): string | null {
  const { returnPeriodYears: y, a, n, b } = rows[i]
  const empty = [!(y > 0) && '確率年', !(a > 0) && 'a', !(n > 0) && 'n'].filter(Boolean)
  if (empty.length > 0) return `${empty.join('・')}を入力してください。`
  if (!Number.isInteger(y) || y < 2 || y > MAX_YEARS) return `確率年は 2～${MAX_YEARS} の整数で入力してください。`
  if (n > 1) return 'n は 1 以下で入力してください。'
  // 強度が正で、継続時間が長いほど総雨量が増えること（5分以上の範囲）
  if (1 + b <= 0 || Math.pow(5, n) * (1 - n) + b < 0) return 'b の値が小さすぎて、雨量を正しく計算できません。符号を確認してください。'
  if (rows.findIndex((r) => r.returnPeriodYears === y) < i) return `1/${y} 年が重複しています。上の行の式を使います。`
  return null
}

export interface EffectiveRegion extends RainfallRegion {
  customYears: number[]            // 手入力の式を使う確率年
}

type RainfallChoice = Pick<BasicConditions, 'prefecture' | 'rainfallRegion' | 'customRainfall'>

// 県の式に、手入力の式を重ねたもの
export function effectiveRegion(b: RainfallChoice): EffectiveRegion | undefined {
  const region = prefectureStandards[b.prefecture]?.rainfall.regions[b.rainfallRegion]
  if (!region) return undefined
  const { regionKey, rows } = b.customRainfall
  const used = regionKey === regionKeyOf(b) ? rows.filter((_, i) => customRowError(rows, i) === null) : []
  const custom = Object.fromEntries(used.map(({ returnPeriodYears, a, n, b }) => [returnPeriodYears, { a, n, b }]))
  const customYears = Object.keys(custom).map(Number)
  return {
    ...region,
    coefficients: { ...region.coefficients, ...custom },
    detailed: region.detailed && { ...region.detailed, ...custom },
    // 地域の注意は、どれも100年の表について（余水吐に使う）。余水吐に使う100年か200年の式を入力すれば当たらない
    notes: customYears.some((y) => y === 100 || y === 200) ? [] : region.notes,
    customYears,
  }
}

// 降雨強度式があり、計画降雨や下流の判定に使える確率年
export function availablePeriods(b: RainfallChoice): number[] {
  const custom = effectiveRegion(b)?.customYears.filter((y) => y <= MAX_PLAN_YEARS) ?? []
  return [...new Set([...prefectureStandards[b.prefecture].availableReturnPeriods, ...custom])].sort((x, y) => x - y)
}

// 選べる計画確率年
export function planPeriods(b: RainfallChoice & Pick<BasicConditions, 'basis'>): number[] {
  const available = availablePeriods(b)
  return b.basis === 'forest' ? FOREST_STANDARDS[b.prefecture].rules.returnPeriods.filter((y) => available.includes(y)) : available
}

// 確率年が長いのに雨が弱くなる組み合わせ。入力の誤りを見つけるため、手入力の式を前後の確率年と比べる
export function customRainfallWarnings(region: EffectiveRegion): string[] {
  const years = Object.keys(region.coefficients).map(Number).sort((x, y) => x - y)
  return years.slice(1).flatMap((y, i) => {
    const shorter = years[i]
    if (![y, shorter].some((v) => region.customYears.includes(v))) return []
    const weak = [10, 60, 1440].find((t) => intensity(t, region.coefficients[y]) < intensity(t, region.coefficients[shorter]) * 0.995)
    return weak ? [`降雨継続時間 ${weak} 分で、1/${y} 年の雨が 1/${shorter} 年より弱くなっています。手入力の係数を確認してください。`] : []
  })
}

export const formulaText = ({ a, n, b }: RainfallCoefficients) =>
  `${a} / ( t^${Number(n.toFixed(4))} ${b < 0 ? '-' : '+'} ${Math.abs(b)} )`
