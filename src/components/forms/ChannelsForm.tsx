import type { ReactNode } from 'react'
import { NumberInput } from '../NumberInput'
import {
  CHANNEL_SHAPE_LABELS, MAX_CHANNELS, newChannel, type ChannelInput, type ChannelShape, type ChannelSurvey,
} from '../../calc/channel'

interface Props {
  value: ChannelInput[]
  riverSpecific: number
  survey: ChannelSurvey | null
  onChange: (v: ChannelInput[]) => void
  onRiverChange: (n: number) => void
}

const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'
type NumberKey = { [K in keyof ChannelInput]: ChannelInput[K] extends number ? K : never }[keyof ChannelInput]

function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      {children}
      {note && <span className="block text-xs text-gray-500 mt-1">{note}</span>}
    </label>
  )
}

// 下流水路の流下能力計算表: 地点ごとに、マニング式で流下能力と比流量を求める
export function ChannelsForm({ value, riverSpecific, survey, onChange, onRiverChange }: Props) {
  const set = (i: number, patch: Partial<ChannelInput>) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const num = (i: number, key: NumberKey, label: string, step: number) => (
    <Field label={label}>
      <NumberInput step={step} className={inputCls} aria-label={`水路${i + 1} ${label}`} value={value[i][key]} onChange={(n) => set(i, { [key]: n })} />
    </Field>
  )
  return (
    <div className="sm:border border-gray-200 rounded max-sm:border-t max-sm:pt-4 sm:p-4 space-y-4">
      <div>
        <h4 className="text-sm font-medium text-gray-700">下流水路の流下能力（流下能力計算表）</h4>
        <p className="text-xs text-gray-500 mt-1">
          下流の水路や河川で、排水能力が変わる地点（3箇所以上）の断面と勾配を入力します。マニング式で流下能力と比流量を求め、
          比流量が最小の地点から許容放流量を計算します。調査は、原則として一級河川まで行います。
          粗度係数は手引に標準の値がないため、管理者に確認して入力してください。
        </p>
      </div>
      {value.map((x, i) => (
        <div key={i} className="space-y-3 border-t border-gray-200 pt-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-end">
            <Field label="地点の名称">
              <input type="text" className={inputCls} aria-label={`水路${i + 1} 名称`} placeholder={`水路${i + 1}`} maxLength={20}
                value={x.name} onChange={(e) => set(i, { name: e.target.value })} />
            </Field>
            <Field label="断面の形">
              <select className={inputCls} aria-label={`水路${i + 1} 断面の形`} value={x.shape} onChange={(e) => set(i, { shape: e.target.value as ChannelShape })}>
                {Object.entries(CHANNEL_SHAPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            {x.shape === 'open' && num(i, 'widthM', '底幅 (m)', 0.1)}
            {x.shape === 'open' && num(i, 'heightM', '高さ (m)', 0.1)}
            {x.shape === 'open' && num(i, 'slopeRatio', '側壁の勾配 1:n の n', 0.1)}
            {x.shape === 'pipe' && num(i, 'widthM', '内径 (m)', 0.1)}
            {x.shape === 'other' && num(i, 'areaM2', '流水断面積 (m²)', 0.01)}
            {x.shape === 'other' && num(i, 'perimeterM', '潤辺 (m)', 0.01)}
            {x.shape !== 'other' && num(i, 'depthPercent', `算定水深 (${x.shape === 'pipe' ? '内径' : '高さ'}の%)`, 5)}
            {num(i, 'slopeInv', '水路の勾配 1/n の n', 10)}
            {num(i, 'roughness', '粗度係数', 0.001)}
            {num(i, 'basinHa', '集水区域面積 (ha)', 0.1)}
          </div>
          <div className="flex flex-wrap justify-between gap-3">
            <p className="text-sm text-gray-600">
              {survey?.points[i] && (
                <>
                  流下能力 {survey.points[i].capacityM3s.toFixed(3)} m³/s、比流量 {survey.points[i].specific.toFixed(3)} m³/s/km²
                  {survey.points[i] === survey.governing && <span className="text-blue-700 font-medium">　最小</span>}
                </>
              )}
            </p>
            <button type="button" aria-label={`水路${i + 1} 削除`} className="text-xs text-red-600 pointer-coarse:min-h-11 pointer-coarse:px-2"
              onClick={() => onChange(value.filter((_, j) => j !== i))}>削除</button>
          </div>
        </div>
      ))}
      {value.length < MAX_CHANNELS && (
        <button type="button" className="text-sm text-blue-600 pointer-coarse:min-h-11 max-md:w-full max-md:min-h-11 max-md:border max-md:border-blue-300 max-md:rounded"
          onClick={() => onChange([...value, newChannel()])}>＋ 調査地点を追加</button>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="流末の放流河川の比流量 (m³/s/km²)" note="河川の管理者に確認した値。調査地点の最小値と比べて、小さい方を使います。ない場合は空欄">
          <NumberInput step={0.1} className={inputCls} value={riverSpecific} onChange={onRiverChange} />
        </Field>
      </div>
      {survey && (
        <div className="text-sm bg-gray-50 rounded p-3">
          許容放流量の計算に使う比流量: <strong>{survey.specific.toFixed(3)} m³/s/km²</strong>（{survey.governing?.name ?? '放流河川'}）
        </div>
      )}
    </div>
  )
}
