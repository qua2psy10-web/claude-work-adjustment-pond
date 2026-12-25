import type { ReactNode } from 'react'
import { NumberInput } from '../NumberInput'
import { GRAVEL_CLOGGING_DIVISOR, GRAVEL_POROSITY, type GravelInput, type GravelResult } from '../../calc/gravel'
import { GROUNDWATER_FACTOR } from '../../calc/infiltration'
import type { SurfaceClass } from '../../standards/general'

interface Props {
  value: GravelInput
  surfaces: SurfaceClass[]
  result: GravelResult | null
  onChange: (v: GravelInput) => void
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

export function GravelForm({ value, surfaces, result, onChange }: Props) {
  const set = <K extends keyof GravelInput>(key: K, v: GravelInput[K]) => onChange({ ...value, [key]: v })
  const number = (key: 'planAreaM2' | 'thicknessM' | 'sandM' | 'permeabilityMh' | 'allowableM3s' | 'orificeM', step: number) => (
    <NumberInput step={step} className={inputCls} value={value[key]} onChange={(n) => set(key, n)} />
  )

  return (
    <div className="sm:border border-gray-200 rounded max-sm:border-t max-sm:pt-4 sm:p-4 space-y-4">
      <label className="flex items-center gap-2 pointer-coarse:min-h-11 text-sm font-medium text-gray-700">
        <input type="checkbox" checked={value.enabled} onChange={(e) => set('enabled', e.target.checked)} />
        砕石空隙貯留浸透施設の効果を見込む（手引 第11条(4)）
      </label>

      {value.enabled && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {surfaces.map((s) => (
              <Field key={s.key} label={`砕石空隙貯留の集水面積のうち${s.label} (ha)`}>
                <NumberInput step={0.01} className={inputCls} value={value.catchment[s.key] ?? 0}
                  onChange={(n) => set('catchment', { ...value.catchment, [s.key]: n })} />
              </Field>
            ))}
          </div>
          <p className="text-xs text-gray-500">
            集水面積は、この施設に雨水が集まる範囲です。流域面積の内数とし、他の浸透施設・オンサイト貯留施設の範囲と重ならないように入力してください。
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <Field label="砕石部の設置面積 (m²)">{number('planAreaM2', 10)}</Field>
            <Field label="砕石層の厚さ (m)" note="1 m 程度とする">{number('thicknessM', 0.1)}</Field>
            <Field label="敷砂の厚さ (m)" note="設計水頭に含め、貯留量には含めない">{number('sandM', 0.05)}</Field>
            <Field label="砕石部の飽和透水係数 k0 (m/h)" note="原則として現地浸透試験の値">{number('permeabilityMh', 0.001)}</Field>
            <Field label="砕石部の底から地下水位まで">
              <select className={inputCls} value={value.groundwaterNear ? 'near' : 'far'}
                onChange={(e) => set('groundwaterNear', e.target.value === 'near')}>
                <option value="near">1m 未満または不明（係数 {GROUNDWATER_FACTOR.near.toFixed(1)}）</option>
                <option value="far">1m 以上（係数 {GROUNDWATER_FACTOR.far.toFixed(1)}）</option>
              </select>
            </Field>
            <Field label="オリフィス付き排水人孔">
              <select className={inputCls} value={value.hasOrifice ? 'yes' : 'no'}
                onChange={(e) => set('hasOrifice', e.target.value === 'yes')}>
                <option value="no">設けない（満杯まで流出しない）</option>
                <option value="yes">設ける（絞って放流する）</option>
              </select>
            </Field>
            {value.hasOrifice && (
              <>
                <Field label="砕石部の許容放流量 (m³/s)" note="空欄の場合は調整池と同じ比流量">{number('allowableM3s', 0.001)}</Field>
                <Field label="砕石部のオリフィスの一辺 (m)" note="空欄の場合は自動設定（正方形）">{number('orificeM', 0.01)}</Field>
              </>
            )}
          </div>
          <p className="text-xs text-gray-500">
            貯留量は、3～4号単粒度砕石の空隙率 {GRAVEL_POROSITY * 100}% で求めた値を、目詰まりを見込んで {GRAVEL_CLOGGING_DIVISOR} で割った値です（手引の解説 3-4-2(3)）。
            貯留浸透ブロックなど、空隙率の異なる材料には対応していません。
          </p>
          {result && (
            <p className="text-sm text-gray-700">
              設計貯留量 <strong>{Math.floor(result.capacityM3 + 1e-6).toLocaleString()} m³</strong>　設計浸透量 <strong>{result.designM3h.toFixed(1)} m³/h</strong>
              {'　'}最大貯留量 <strong>{result.storageM3.toLocaleString()} m³</strong>（{result.isFull ? '満杯になる' : '満杯にならない'}）
              {'　'}最大流入量 <strong>{result.peakInflowM3s.toFixed(3)} m³/s</strong> → 最大流出量 <strong>{result.peakOutflowM3s.toFixed(3)} m³/s</strong>
              {result.orifice && <>　オリフィス <strong>{result.orifice.widthM.toFixed(3)} m 角</strong></>}
              {!result.orifice && <>　降雨終了後の排水時間 <strong>{result.drainMin === null ? '計算期間内に終わらない' : `${(result.drainMin / 60).toFixed(1)} 時間`}</strong></>}
            </p>
          )}
        </>
      )}
    </div>
  )
}
