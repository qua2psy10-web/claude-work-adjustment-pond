import { orificeSize } from '../../calc/orifice'
import type { ReactNode } from 'react'
import { NumberInput } from '../NumberInput'
import { DAM_TYPE_LABELS, type DamType } from '../../standards/forest'
import { GENERAL_STANDARDS } from '../../standards/general'
import { InfiltrationForm } from './InfiltrationForm'
import { OnsiteForm } from './OnsiteForm'
import { GravelForm } from './GravelForm'
import { PeriodsForm } from './PeriodsForm'
import { prefectureStandards } from '../../standards/ibaraki'
import type { GeneralInput, GeneralResult, StorageMethod } from '../../calc/general'

interface Props {
  value: GeneralInput
  prefecture: string
  returnPeriodYears: number
  result: GeneralResult | null
  errors: string[]
  onChange: (v: GeneralInput) => void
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

export function GeneralForm({ value, prefecture, returnPeriodYears, result, errors, onChange }: Props) {
  const standard = GENERAL_STANDARDS[prefecture]
  const set = <K extends keyof GeneralInput>(key: K, v: GeneralInput[K]) => onChange({ ...value, [key]: v })
  const developedHa = value.areas[standard.surfaces[0].key] ?? 0
  const autoSediment = standard.sediment.find((s) => s.id === standard.autoSediment(developedHa))!
  const sediment = standard.sediment.find((s) => s.id === value.sedimentOption) ?? autoSediment

  return (
    <div className="space-y-6 border-t border-gray-200 pt-6">
      <div>
        <h3 className="text-sm font-semibold text-gray-700">流域・調整池の条件</h3>
        <p className="text-xs text-gray-500 mt-1">準拠: {standard.title}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {standard.surfaces.map((s) => (
          <Field key={s.key} label={`${s.label}の面積 (ha)`} note={`流出係数 ${s.runoff.toFixed(2)}（${s.note}）`}>
            <NumberInput step={0.01} className={inputCls} value={value.areas[s.key] ?? 0}
              onChange={(n) => set('areas', { ...value.areas, [s.key]: n })} />
          </Field>
        ))}
        {standard.runoffCap !== null && (
          <label className="sm:col-span-2 flex items-center gap-2 pointer-coarse:min-h-11 text-sm text-gray-700">
            <input type="checkbox" checked={value.capRunoff} onChange={(e) => set('capRunoff', e.target.checked)} />
            合成流出係数の上限を {standard.runoffCap.toFixed(1)} とする（手引で認められた緩和）
          </label>
        )}
      </div>

      {standard.exactMethod && (
        <Field label="洪水調節容量の計算方法"
          note={value.storageMethod === 'exact' ? '③構造設計の池の寸法と④放流設備のオリフィスを使って、24時間降雨の貯留を追跡します' : undefined}>
          <select value={value.storageMethod} onChange={(e) => set('storageMethod', e.target.value as StorageMethod)} className={inputCls}>
            <option value="exact">厳密計算法（県の標準）</option>
            <option value="simplified">簡便式</option>
            {standard.plan1 && <option value="plan1">雨水排水計画その1（地域別の容量）</option>}
          </select>
        </Field>
      )}
      {standard.plan1 && value.storageMethod === 'plan1' && (
        <div className="space-y-3">
          <Field label="1ha当たりの必要洪水調節容量" note="手引の図4-1 による区域。浸透施設やオンサイト貯留施設を計画する場合、暫定調整池の場合は、その1を使えません">
            <select value={value.plan1Area} onChange={(e) => set('plan1Area', e.target.value)} className={inputCls}>
              <option value="">選択してください</option>
              {standard.plan1.areas.map((a) => <option key={a.id} value={a.id}>{a.rate.toLocaleString()} m³/ha の区域</option>)}
            </select>
          </Field>
          <dl className="text-xs text-gray-600 bg-gray-50 rounded p-3 space-y-2">
            {standard.plan1.areas.map((a) => (
              <div key={a.id} className={a.id === value.plan1Area ? 'text-gray-900' : ''}>
                <dt className="font-semibold">{a.rate.toLocaleString()} m³/ha</dt><dd>{a.places}</dd>
              </div>
            ))}
            {!result?.plan1 && <div>{standard.plan1.note}</div>}
          </dl>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        <Field label="堆砂量の区分">
          <select value={value.sedimentOption} onChange={(e) => set('sedimentOption', e.target.value)} className={inputCls}>
            <option value="">自動（{autoSediment.label}）</option>
            {standard.sediment.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        {sediment.perYear && (
          <Field label="堆砂量を見込む年数 (年)" note={`空欄の場合は ${sediment.standardYears} 年`}>
            <NumberInput step={0.5} className={inputCls} value={value.sedimentYears} onChange={(n) => set('sedimentYears', n)} />
          </Field>
        )}
        <Field label="堆砂量の対象面積 (ha)"
          note={`空欄の場合は${standard.sedimentArea === 'first' ? `${standard.surfaces[0].label}の面積` : '流域面積の全体'}`}>
          <NumberInput step={0.01} className={inputCls} value={value.sedimentAreaHa} onChange={(n) => set('sedimentAreaHa', n)} />
        </Field>
        <Field label="調整池の形式">
          <select value={value.pondType} onChange={(e) => set('pondType', e.target.value as DamType)} className={inputCls}>
            {Object.entries(DAM_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        {value.pondType !== 'excavated' && (
          <Field label="余水吐の越流幅 (m)">
            <NumberInput step={0.1} className={inputCls} value={value.spillwayWidthM} onChange={(n) => set('spillwayWidthM', n)} />
          </Field>
        )}
        {value.pondType === 'fill' && standard.fillMaterials && (
          <Field label="堤体の土質" note="法面勾配の基準が土質で変わります。かっこ内は土質分類の記号です">
            <select value={value.fillMaterial} onChange={(e) => set('fillMaterial', e.target.value)} className={inputCls}>
              <option value="">選択してください</option>
              {standard.fillMaterials.map((m) => <option key={m.id} value={m.id}>{m.label}　上流 1:{m.upstream} 下流 1:{m.downstream}</option>)}
            </select>
          </Field>
        )}
      </div>

      {standard.exactMethod && value.storageMethod === 'exact' && (
        <>
          <PeriodsForm
            value={value.extraPeriods}
            planYears={returnPeriodYears}
            available={prefectureStandards[prefecture].availableReturnPeriods}
            onChange={(v) => set('extraPeriods', v)}
          />
          <InfiltrationForm
            value={value.infiltration}
            surfaces={standard.surfaces}
            onsite={value.onsite.enabled}
            separated={value.onsite.enabled || value.gravel.enabled}
            results={result?.exact?.infiltration?.zones.map((z) => z.design) ?? []}
            onChange={(v) => set('infiltration', v)}
          />
          <OnsiteForm
            value={value.onsite}
            surfaces={standard.surfaces}
            infiltration={value.infiltration.enabled}
            result={result?.exact?.onsite?.design ?? null}
            onChange={(v) => set('onsite', v)}
          />
          <GravelForm
            value={value.gravel}
            surfaces={standard.surfaces}
            result={result?.exact?.gravel?.design ?? null}
            onChange={(v) => set('gravel', v)}
          />
        </>
      )}

      {errors.length > 0 && (
        <ul className="text-sm text-red-700 bg-red-50 rounded p-3 space-y-1">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      {result && (
        <div className="text-sm bg-blue-50 rounded p-4 space-y-1">
          <div>流域面積: <strong>{result.basinAreaHa.toFixed(3)} ha</strong>　合成流出係数: <strong>{result.runoff.toFixed(3)}</strong></div>
          <div>洪水調節容量: <strong>{result.floodStorageM3.toLocaleString()} m³</strong> ＋ 堆砂量: <strong>{result.sedimentM3.toLocaleString()} m³</strong> ＝ 必要貯留量: <strong>{result.requiredStorageM3.toLocaleString()} m³</strong></div>
          {result.exact?.infiltration && (
            <div>
              浸透施設の効果: 洪水調節容量 {result.exact.infiltration.floodStorageWithoutM3.toLocaleString()} m³ → <strong>{result.exact.infiltration.floodStorageWithM3.toLocaleString()} m³</strong>
              （設計浸透量 {result.exact.infiltration.zones.reduce((s, z) => s + z.design.designM3h, 0).toFixed(1)} m³/h）
            </div>
          )}
          {result.exact?.onsite && (
            <div>
              オンサイト貯留施設の効果: 洪水調節容量 {result.exact.onsite.floodStorageWithoutM3.toLocaleString()} m³ → <strong>{result.floodStorageM3.toLocaleString()} m³</strong>
              （オンサイトの貯留量 {result.exact.onsite.design.storageM3.toLocaleString()} m³）
            </div>
          )}
          {result.exact?.gravel && (
            <div>
              砕石空隙貯留浸透施設の効果: 洪水調節容量 {result.exact.gravel.floodStorageWithoutM3.toLocaleString()} m³ → <strong>{result.floodStorageM3.toLocaleString()} m³</strong>
              （空隙の貯留量 {result.exact.gravel.design.storageM3.toLocaleString()} m³）
            </div>
          )}
          {result.exact && result.exact.orifices.length > 0 && (
            <div>
              オリフィス: {result.exact.orifices.map((o, i) => (
                <span key={o.stage}>
                  {i > 0 && '、'}{result.exact!.orifices.length > 1 && `${o.stage}段目 `}
                  <strong>{orificeSize(o)} m</strong>{o.count > 1 && ` × ${o.count} 個`}
                  {o.stage === 1 && result.exact!.autoSized && '（自動設定）'}
                </span>
              ))}
              {'　'}最大放流量: <strong>{result.exact.routing.maxOutflowM3s.toFixed(3)} m³/s</strong>
            </div>
          )}
          {result.exact && result.exact.periods.length > 1 && (
            <div>
              確率年ごとの放流量: {result.exact.periods.map((x, i) => (
                <span key={x.returnPeriodYears}>{i > 0 && '、'}1/{x.returnPeriodYears} 年 <strong>{x.ok ? 'OK' : 'NG'}</strong></span>
              ))}
            </div>
          )}
          {result.spillway && <div>余水吐の設計流量: <strong>{result.spillway.dischargeM3s.toFixed(3)} m³/s</strong>（1/{result.spillway.returnPeriod} 年確率 × {result.spillway.factor}、越流水深 {result.spillway.headM.toFixed(2)} m）</div>}
        </div>
      )}
      <div className="space-y-2">
        {[...(result?.warnings ?? []), ...standard.notes].map((w) => (
          <p key={w} className="text-xs text-amber-800 bg-amber-50 rounded p-2">{w}</p>
        ))}
      </div>
    </div>
  )
}
