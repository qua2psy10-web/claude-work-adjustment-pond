import { NumberInput } from '../NumberInput'
import {
  CLOGGING_FACTOR, FACILITY_TYPES, GROUNDWATER_FACTOR, newFacility,
  type Facility, type FacilityType, type InfiltrationInput, type InfiltrationResult,
} from '../../calc/infiltration'
import type { SurfaceClass } from '../../standards/general'

interface Props {
  value: InfiltrationInput
  surfaces: SurfaceClass[]
  onsite: boolean               // オンサイト貯留施設を見込んでいる
  separated: boolean            // 他の施設を経由する区域がある（直接流入する区域と区別して示す）
  results: InfiltrationResult[] // 流入先の区域ごとの結果
  onChange: (v: InfiltrationInput) => void
}

const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'
const cellCls = 'w-full border border-gray-300 rounded px-2 py-1 text-sm'

export function InfiltrationForm({ value, surfaces, onsite, separated, results, onChange }: Props) {
  const set = <K extends keyof InfiltrationInput>(key: K, v: InfiltrationInput[K]) => onChange({ ...value, [key]: v })
  const setFacility = (i: number, patch: Partial<Facility>) =>
    set('facilities', value.facilities.map((f, j) => (j === i ? { ...f, ...patch } : f)))

  // オンサイト貯留施設を使わなくなっても、流入先を変更できるように列を残す
  const showTarget = onsite || value.facilities.some((f) => f.onsite)
  const total = (pick: (r: InfiltrationResult) => number) => results.reduce((s, r) => s + pick(r), 0)

  return (
    <div className="sm:border border-gray-200 rounded max-sm:border-t max-sm:pt-4 sm:p-4 space-y-4">
      <label className="flex items-center gap-2 pointer-coarse:min-h-11 text-sm font-medium text-gray-700">
        <input type="checkbox" checked={value.enabled} onChange={(e) => set('enabled', e.target.checked)} />
        浸透施設の効果を見込む（手引 第10条）
      </label>

      {value.enabled && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {surfaces.map((s) => (
              <label key={s.key} className="block">
                <span className="block text-sm font-medium text-gray-700 mb-1">{separated ? '調整池へ直接流入する' : ''}浸透処理面積のうち{s.label} (ha)</span>
                <NumberInput step={0.01} className={inputCls} value={value.treated[s.key] ?? 0}
                  onChange={(n) => set('treated', { ...value.treated, [s.key]: n })} />
              </label>
            ))}
            <label className="block">
              <span className="block text-sm font-medium text-gray-700 mb-1">飽和透水係数 k0 (m/h)</span>
              <NumberInput step={0.001} className={inputCls} value={value.permeabilityMh} onChange={(n) => set('permeabilityMh', n)} />
              <span className="block text-xs text-gray-500 mt-1">原則として現地浸透試験の値（1 cm/s = 36 m/h）</span>
            </label>
            <label className="block">
              <span className="block text-sm font-medium text-gray-700 mb-1">浸透面から地下水位までの距離</span>
              <select className={inputCls} value={value.groundwaterNear ? 'near' : 'far'}
                onChange={(e) => set('groundwaterNear', e.target.value === 'near')}>
                <option value="near">1m 未満または不明（係数 {GROUNDWATER_FACTOR.near.toFixed(1)}）</option>
                <option value="far">1m 以上（係数 {GROUNDWATER_FACTOR.far.toFixed(1)}）</option>
              </select>
            </label>
          </div>
          <p className="text-xs text-gray-500">浸透処理面積は、浸透施設に雨水が集まる範囲の面積です。上で入力した流域面積の内数として入力してください。
            {onsite && 'オンサイト貯留施設に集まる範囲は、下のオンサイト貯留施設の欄に入力します。'}
            {separated && !onsite && '砕石空隙貯留浸透施設に集まる範囲は含めません。'}
          </p>

          <table className="stack-table w-full text-sm [--cols:2]">
            <thead>
              <tr className="text-xs text-gray-600 text-left">
                <th className="font-medium pb-1">施設</th>
                {showTarget && <th className="font-medium pb-1">流入先</th>}
                <th className="font-medium pb-1">幅 W (m)</th>
                <th className="font-medium pb-1">設計水頭 H (m)</th>
                <th className="font-medium pb-1">安全率 α</th>
                <th className="font-medium pb-1">単位設計浸透量 (m³/h)</th>
                <th className="font-medium pb-1">数量</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {value.facilities.map((f, i) => {
                const type = FACILITY_TYPES[f.type]
                const name = `${i + 1}行目`
                const computed = results.flatMap((r) => r.facilities).find((r) => r.facility === f)
                return (
                  <tr key={i} className="align-middle">
                    <td data-label={`施設 ${i + 1}`} className="pr-2 py-1 max-md:col-span-2">
                      <select aria-label={`${name} 施設`} className={cellCls} value={f.type}
                        onChange={(e) => setFacility(i, { ...newFacility(e.target.value as FacilityType), quantity: f.quantity, onsite: f.onsite })}>
                        {Object.entries(FACILITY_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
                      </select>
                    </td>
                    {showTarget && (
                      <td data-label="流入先" className="pr-2 max-md:col-span-2">
                        <select aria-label={`${name} 流入先`} className={`${cellCls} min-w-28`} value={f.onsite ? 'onsite' : 'pond'}
                          onChange={(e) => setFacility(i, { onsite: e.target.value === 'onsite' })}>
                          <option value="pond">調整池</option>
                          <option value="onsite">オンサイト</option>
                        </select>
                      </td>
                    )}
                    <td data-label="幅 W (m)" className="pr-2">
                      {(f.type === 'pit' || f.type === 'trench') && (
                        <NumberInput aria-label={`${name} 幅`} step={0.05} className={cellCls} value={f.widthM} onChange={(n) => setFacility(i, { widthM: n })} />
                      )}
                    </td>
                    <td data-label="設計水頭 H (m)" className="pr-2">
                      {f.type !== 'other' && (
                        <NumberInput aria-label={`${name} 設計水頭`} step={0.05} className={cellCls} value={f.headM} onChange={(n) => setFacility(i, { headM: n })} />
                      )}
                    </td>
                    <td data-label="安全率 α" className="pr-2">
                      {f.type !== 'other' && (
                        <NumberInput aria-label={`${name} 安全率`} step={0.1} max={1} placeholder={type.safety.toFixed(1)} className={cellCls}
                          value={f.safety} onChange={(n) => setFacility(i, { safety: Math.min(1, n) })} />
                      )}
                    </td>
                    <td data-label="単位設計浸透量 (m³/h)" className="pr-2">
                      {f.type === 'other'
                        ? <NumberInput aria-label={`${name} 単位設計浸透量`} step={0.001} className={cellCls} value={f.unitM3h} onChange={(n) => setFacility(i, { unitM3h: n })} />
                        : <span className="font-mono text-gray-600">{computed ? computed.unitM3h.toFixed(4) : '－'}</span>}
                    </td>
                    <td data-label="数量" className="pr-2">
                      <div className="flex items-center gap-1">
                        <NumberInput aria-label={`${name} 数量`} step={1} className={cellCls} value={f.quantity} onChange={(n) => setFacility(i, { quantity: n })} />
                        <span className="text-xs text-gray-500 w-5">{type.unit}</span>
                      </div>
                    </td>
                    <td className="max-md:col-span-2">
                      <button type="button" aria-label={`${name} 削除`} className="text-xs text-red-600 whitespace-nowrap pointer-coarse:min-h-11 pointer-coarse:px-2 max-md:w-full max-md:min-h-11 max-md:border max-md:border-red-200 max-md:rounded"
                        onClick={() => set('facilities', value.facilities.filter((_, j) => j !== i))}>削除</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <button type="button" className="text-sm text-blue-600 pointer-coarse:min-h-11 max-md:w-full max-md:min-h-11 max-md:border max-md:border-blue-300 max-md:rounded"
            onClick={() => set('facilities', [...value.facilities, newFacility('pit')])}>＋ 施設を追加</button>
          <p className="text-xs text-gray-500">
            単位設計浸透量 = 目詰まり {CLOGGING_FACTOR} × 地下水位の係数 × 安全率 α × k0 × 比浸透量（手引の解説 表3-6）。
            安全率は空欄で標準値になります。ここに入力した施設の空隙にたまる量は見込みません（砕石空隙貯留浸透施設は、下の専用の欄に入力します）。
          </p>
          {results.length > 0 && (
            <p className="text-sm text-gray-700">
              設計浸透量 <strong>{total((r) => r.designM3h).toFixed(1)} m³/h</strong>　浸透処理面積 <strong>{total((r) => r.treatedHa).toFixed(3)} ha</strong>　設計浸透強度 <strong>{results.map((r) => r.intensityMmhr.toFixed(2)).join('・')} mm/h</strong>{results.length > 1 && '（調整池側・オンサイト側）'}
            </p>
          )}
        </>
      )}
    </div>
  )
}
