import { NumberInput } from '../NumberInput'
import { calcRainfallIntensity } from '../../calc/hydrology'
import {
  customRainfallWarnings, customRowError, defaultCustomRainfall, effectiveRegion, MAX_CUSTOM_ROWS, newCustomRow, regionKeyOf,
  type CustomRainfallRow,
} from '../../standards/customRainfall'
import { prefectureStandards } from '../../standards/ibaraki'
import type { BasicConditions } from '../../types'

interface Props { basic: BasicConditions; onChange: (v: BasicConditions['customRainfall']) => void }

const inputCls = 'w-full border border-gray-300 rounded px-2 py-2 text-sm'
const linkCls = 'text-sm text-blue-600 pointer-coarse:min-h-11'
const FIELDS: { key: keyof CustomRainfallRow; label: string; step: number }[] = [
  { key: 'returnPeriodYears', label: '確率年', step: 1 }, { key: 'a', label: 'a', step: 1 },
  { key: 'n', label: 'n', step: 0.01 }, { key: 'b', label: 'b', step: 0.1 },
]

// 降雨強度式の手入力
export function CustomRainfallForm({ basic, onChange }: Props) {
  const value = basic.customRainfall
  const key = regionKeyOf(basic)
  const { rows } = value
  const setRows = (next: CustomRainfallRow[]) => onChange(next.length > 0 ? { ...value, regionKey: key, rows: next } : defaultCustomRainfall())
  const region = effectiveRegion(basic)

  if (rows.length === 0) {
    return <button type="button" className={`${linkCls} text-left`} onClick={() => setRows([newCustomRow()])}>＋ 降雨強度式を手入力する（県の資料に式がない確率年や、市町の式を使う場合）</button>
  }
  if (value.regionKey !== key) {
    const [pref, name] = value.regionKey.split('/')
    const from = prefectureStandards[pref]?.rainfall.regions[name]?.name ?? '別の地域'
    return (
      <div className="text-sm text-amber-800 bg-amber-50 rounded p-3 space-y-2">
        <p>手入力の降雨強度式（{rows.length}件）は「{from}」で入力したものなので、この地域では使っていません。</p>
        <div className="flex flex-wrap gap-4">
          <button type="button" className={linkCls} onClick={() => onChange({ ...value, regionKey: key })}>この地域で使う</button>
          <button type="button" className="text-sm text-red-600 pointer-coarse:min-h-11" onClick={() => setRows([])}>手入力の式を削除</button>
        </div>
      </div>
    )
  }
  return (
    <div className="sm:border border-gray-200 rounded max-sm:border-t max-sm:pt-4 sm:p-4 space-y-4">
      <div>
        <h3 className="text-sm font-medium text-gray-700">手入力の降雨強度式　r = a / (t^n + b)</h3>
        <p className="text-xs text-gray-500 mt-1">
          r は mm/hr、t は分。t に指数がない式は n = 1、b がない式は b = 0、√t の式は n = 0.5 とします。引き算の式は b をマイナスで入力します。
          県の式がある確率年では、手入力の式を優先します。100年を超える式は、余水吐だけに使います。
        </p>
      </div>
      {rows.map((row, i) => {
        const error = customRowError(rows, i)
        return (
          <div key={i} className="space-y-2 border-t border-gray-200 pt-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {FIELDS.map(({ key: k, label, step }) => (
                <label key={k} className="block">
                  <span className="block text-xs text-gray-600 mb-1">{label}</span>
                  <NumberInput aria-label={`手入力の式${i + 1} ${label}`} className={inputCls} value={row[k]} step={step} signed={k === 'b'}
                    onChange={(n) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: n } : r)))} />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap justify-between gap-3">
              {error ? <p className="text-xs text-red-700">{error}{!error.includes('重複') && 'この行は計算に使っていません。'}</p> : (
                <p className="text-xs text-gray-600">確認用の降雨強度: {[10, 60, 1440].map((t) => `${t}分 ${calcRainfallIntensity(t, row).toFixed(1)}`).join('、')} mm/hr</p>
              )}
              <button type="button" aria-label={`手入力の式${i + 1} 削除`} className="text-xs text-red-600 pointer-coarse:min-h-11 pointer-coarse:px-2"
                onClick={() => setRows(rows.filter((_, j) => j !== i))}>削除</button>
            </div>
          </div>
        )
      })}
      {rows.length < MAX_CUSTOM_ROWS && <button type="button" className={linkCls} onClick={() => setRows([...rows, newCustomRow()])}>＋ 式を追加</button>}
      <label className="block">
        <span className="block text-sm font-medium text-gray-700 mb-1">手入力の式の出典</span>
        <input type="text" maxLength={80} className={inputCls} placeholder="例: ○○県河川課の回答（令和9年1月）" value={value.source}
          onChange={(e) => onChange({ ...value, source: e.target.value })} />
        {value.source.trim() === '' && <span className="block text-xs text-amber-800 mt-1">計算書に載せるため、出典を入力してください。</span>}
      </label>
      {region && customRainfallWarnings(region).map((w) => <p key={w} className="text-xs text-amber-800 bg-amber-50 rounded p-2">{w}</p>)}
    </div>
  )
}
