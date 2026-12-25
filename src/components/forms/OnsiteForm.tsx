import type { ReactNode } from 'react'
import { NumberInput } from '../NumberInput'
import type { OnsiteInput, OnsiteResult } from '../../calc/onsite'
import type { SurfaceClass } from '../../standards/general'

interface Props {
  value: OnsiteInput
  surfaces: SurfaceClass[]
  infiltration: boolean         // 浸透施設を見込んでいる
  result: OnsiteResult | null
  onChange: (v: OnsiteInput) => void
}

const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'

function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      {children}
      {note && <span className="block text-xs text-gray-500 mt-1">{note}</span>}
    </label>
  )
}

export function OnsiteForm({ value, surfaces, infiltration, result, onChange }: Props) {
  const set = <K extends keyof OnsiteInput>(key: K, v: OnsiteInput[K]) => onChange({ ...value, [key]: v })
  const number = (key: 'storageAreaM2' | 'maxDepthM' | 'gutterDepthM' | 'allowableM3s' | 'orificeM', step: number) => (
    <NumberInput step={step} className={inputCls} value={value[key]} onChange={(n) => set(key, n)} />
  )

  return (
    <div className="sm:border border-gray-200 rounded max-sm:border-t max-sm:pt-4 sm:p-4 space-y-4">
      <label className="flex items-center gap-2 pointer-coarse:min-h-11 text-sm font-medium text-gray-700">
        <input type="checkbox" checked={value.enabled} onChange={(e) => set('enabled', e.target.checked)} />
        オンサイト貯留施設の効果を見込む（手引 第11条）
      </label>

      {value.enabled && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {surfaces.map((s) => (
              <Field key={s.key} label={`集水面積のうち${s.label} (ha)`}>
                <NumberInput step={0.01} className={inputCls} value={value.catchment[s.key] ?? 0}
                  onChange={(n) => set('catchment', { ...value.catchment, [s.key]: n })} />
              </Field>
            ))}
            {infiltration && surfaces.map((s) => (
              <Field key={s.key} label={`集水面積のうち浸透処理する${s.label} (ha)`}>
                <NumberInput step={0.01} className={inputCls} value={value.infiltrated[s.key] ?? 0}
                  onChange={(n) => set('infiltrated', { ...value.infiltrated, [s.key]: n })} />
              </Field>
            ))}
          </div>
          <p className="text-xs text-gray-500">
            集水面積は、駐車場などの貯留場所に雨水が集まる範囲です。流域面積の内数として入力してください。
            {infiltration && 'この範囲に置く浸透施設は、上の表で流入先を「オンサイト」にしてください。'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <Field label="貯留面積 (m²)" note="駐車場などで水をためる範囲">{number('storageAreaM2', 10)}</Field>
            <Field label="最大貯留水深 (m)" note="地盤面から。駐車場は 0.3 m まで">{number('maxDepthM', 0.05)}</Field>
            <Field label="側溝の深さ (m)" note="側溝の底にオリフィスを設ける">{number('gutterDepthM', 0.05)}</Field>
            <Field label="施設の許容放流量 (m³/s)" note="空欄の場合は調整池と同じ比流量">{number('allowableM3s', 0.001)}</Field>
            <Field label="オリフィスの一辺 (m)" note="空欄の場合は自動設定（正方形）">{number('orificeM', 0.01)}</Field>
          </div>
          <p className="text-xs text-gray-500">
            側溝にたまる量は見込みません。満水になった後は、あふれた分が調整池に流入するものとします。
            完成後の堆砂量は、集水面積を除いた面積で計算できます（手引の解説 計算例-1）。その場合は「堆砂量の対象面積」に入力してください。
          </p>
          {result && (
            <p className="text-sm text-gray-700">
              貯留量 <strong>{result.storageM3.toLocaleString()} m³</strong>（貯留可能容量 {Math.floor(result.capacityM3 + 1e-6).toLocaleString()} m³）　水深 <strong>{result.depthM.toFixed(3)} m</strong>
              {'　'}最大放流量 <strong>{result.routing.maxOutflowM3s.toFixed(3)} m³/s</strong>　オリフィス <strong>{result.orifice.widthM.toFixed(3)} m 角</strong>
              {'　'}降雨終了後の排水時間 <strong>{result.drainMin === null ? '計算期間内に終わらない' : `${(result.drainMin / 60).toFixed(1)} 時間`}</strong>
            </p>
          )}
        </>
      )}
    </div>
  )
}
