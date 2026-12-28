import type { ReactNode } from 'react'
import { NumberInput } from '../NumberInput'
import { MAX_FLOOD_POINTS, newFloodPoint, type FloodPointInput, type FloodPointStatus, type FloodResult } from '../../calc/forestFlood'
import { FLOOD_STATUS_LABELS } from '../../standards/forest'

interface Props {
  value: FloodPointInput[]
  prefecture: string
  planYears: number               // 計画確率年
  available: number[]             // 降雨強度式のある確率年
  result: FloodResult | null
  onChange: (v: FloodPointInput[]) => void
}

const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      {children}
    </label>
  )
}

const statusColor = (s: FloodPointStatus) => (s === 'capable' || s === 'minor' || s === 'other' ? 'text-gray-500' : 'text-blue-700 font-medium')

// 水害の防止: 下流の地点ごとに、計画確率年と n 年確率の許容放流量を求める
export function FloodPointsForm({ value, prefecture, planYears, available, result, onChange }: Props) {
  const shorter = available.filter((y) => y < planYears).sort((a, b) => b - a)
  const set = (i: number, patch: Partial<FloodPointInput>) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const num = (i: number, key: 'areaHa' | 'runoffC' | 'concentrationTimeMin' | 'capacityM3s', label: string, step: number) => (
    <Field label={label}>
      <NumberInput step={step} className={inputCls} aria-label={`地点${i + 1} ${label}`} value={value[i][key]} onChange={(n) => set(i, { [key]: n })} />
    </Field>
  )

  return (
    <div className="sm:border border-gray-200 rounded max-sm:border-t max-sm:pt-4 sm:p-4 space-y-4">
      <div>
        <h4 className="text-sm font-medium text-gray-700">水害の防止（1/{planYears} 年及び n 年確率の許容放流量）</h4>
        <p className="text-xs text-gray-500 mt-1">
          下流に、開発後の 1/{planYears} 年確率のピーク流量を安全に流せない地点がある場合に追加します。
          その地点が流せる n 年確率も含めて、確率年ごとの許容放流量と放流量を判定します。
          地点の選定には、河川等の管理者との協議や同意が必要です。
          {prefecture === 'chiba' && '千葉県では、開発行為に係る森林の面積が 10 ha 未満なら、管理者が必要とする場合を除き不要です。'}
        </p>
      </div>
      {value.map((x, i) => (
        <div key={i} className="space-y-3 border-t border-gray-200 pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 items-end">
            <Field label="地点の名称">
              <input type="text" className={inputCls} aria-label={`地点${i + 1} 名称`} placeholder={`地点${i + 1}`} maxLength={20}
                value={x.name} onChange={(e) => set(i, { name: e.target.value })} />
            </Field>
            {num(i, 'areaHa', '集水面積 (ha)', 0.1)}
            {num(i, 'runoffC', '開発前流出係数', 0.05)}
            {num(i, 'concentrationTimeMin', '洪水到達時間 (分)', 1)}
            {num(i, 'capacityM3s', '流下能力 (m³/s)', 0.01)}
            <Field label="n 年確率">
              <select className={inputCls} aria-label={`地点${i + 1} n年確率`} value={x.returnPeriodYears}
                onChange={(e) => set(i, { returnPeriodYears: Number(e.target.value) })}>
                <option value={0}>自動（流下能力から）</option>
                {[...(x.returnPeriodYears > 0 && !shorter.includes(x.returnPeriodYears) ? [x.returnPeriodYears] : []), ...shorter]
                  .map((y) => <option key={y} value={y}>1/{y} 年</option>)}
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={x.required} onChange={(e) => set(i, { required: e.target.checked })} />
              河川等の管理者が必要と判断した地点
            </label>
            <button type="button" aria-label={`地点${i + 1} 削除`} className="text-xs text-red-600 pointer-coarse:min-h-11 pointer-coarse:px-2"
              onClick={() => onChange(value.filter((_, j) => j !== i))}>削除</button>
          </div>
        </div>
      ))}
      {value.length < MAX_FLOOD_POINTS && (
        <button type="button" className="text-sm text-blue-600 pointer-coarse:min-h-11 max-md:w-full max-md:min-h-11 max-md:border max-md:border-blue-300 max-md:rounded"
          onClick={() => onChange([...value, newFloodPoint()])}>＋ 下流の地点を追加</button>
      )}
      {result && (
        <div className="text-sm bg-gray-50 rounded p-3 space-y-1">
          {result.points.map((p, i) => (
            <div key={i}>
              {p.name}: <span className={statusColor(p.status)}>{FLOOD_STATUS_LABELS[p.status]}</span>
              <span className="text-gray-600">
                （増加率 {(p.increase * 100).toFixed(1)}%、1/{planYears} 年 {p.planAllowableM3s.toFixed(3)} m³/s
                {p.returnPeriodYears < planYears && `、1/${p.returnPeriodYears} 年 ${p.periodAllowableM3s.toFixed(3)} m³/s`}）
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
