import { NumberInput } from '../NumberInput'
import { MAX_EXTRA_PERIODS, type PeriodAllowable } from '../../calc/general'

interface Props {
  value: PeriodAllowable[]
  planYears: number               // 計画確率年
  available: number[]             // 降雨強度式のある確率年
  onChange: (v: PeriodAllowable[]) => void
}

const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'

// 計画確率年より短い確率年の許容放流量
export function PeriodsForm({ value, planYears, available, onChange }: Props) {
  const used = value.map((x) => x.returnPeriodYears)
  const shorter = available.filter((y) => y < planYears).sort((a, b) => b - a)
  const next = shorter.find((y) => !used.includes(y))
  const set = (i: number, patch: Partial<PeriodAllowable>) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  return (
    <div className="sm:border border-gray-200 rounded max-sm:border-t max-sm:pt-4 sm:p-4 space-y-4">
      <div>
        <h4 className="text-sm font-medium text-gray-700">確率年ごとの許容放流量</h4>
        <p className="text-xs text-gray-500 mt-1">
          計画確率年（1/{planYears} 年）の許容放流量のほかに、より短い確率年でも放流量の上限が決められている場合に追加します。
          同じ池とオリフィスで確率年ごとに貯留追跡計算を行い、すべて満たすかを判定します。
        </p>
      </div>
      {value.map((x, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <label className="block">
            <span className="block text-sm font-medium text-gray-700 mb-1">確率年</span>
            <select className={inputCls} aria-label={`追加${i + 1} 確率年`} value={x.returnPeriodYears}
              onChange={(e) => set(i, { returnPeriodYears: Number(e.target.value) })}>
              {[...(shorter.includes(x.returnPeriodYears) ? [] : [x.returnPeriodYears]), ...shorter].map((y) => (
                <option key={y} value={y} disabled={y !== x.returnPeriodYears && used.includes(y)}>1/{y} 年</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-sm font-medium text-gray-700 mb-1">許容放流量 (m³/s)</span>
            <NumberInput step={0.001} className={inputCls} aria-label={`追加${i + 1} 許容放流量`} value={x.allowableM3s}
              onChange={(n) => set(i, { allowableM3s: n })} />
          </label>
          <button type="button" aria-label={`追加${i + 1} 削除`} className="text-xs text-red-600 pb-2.5 pointer-coarse:min-h-11 pointer-coarse:px-2"
            onClick={() => onChange(value.filter((_, j) => j !== i))}>削除</button>
        </div>
      ))}
      {next !== undefined && value.length < MAX_EXTRA_PERIODS && (
        <button type="button" className="text-sm text-blue-600 pointer-coarse:min-h-11 max-md:w-full max-md:min-h-11 max-md:border max-md:border-blue-300 max-md:rounded"
          onClick={() => onChange([...value, { returnPeriodYears: next, allowableM3s: 0 }])}>＋ 確率年を追加</button>
      )}
    </div>
  )
}
