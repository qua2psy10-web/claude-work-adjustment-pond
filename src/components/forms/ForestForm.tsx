import type { ReactNode } from 'react'
import { NumberInput } from '../NumberInput'
import { ChannelsForm } from './ChannelsForm'
import { FloodPointsForm } from './FloodPointsForm'
import {
  COVERS, COVER_LABELS, DAM_TYPE_LABELS, FOREST_RUNOFF, FOREST_STANDARDS, PERMEABILITY_LABELS, SEDIMENT_RATES,
  type DamType, type ForestCover, type Permeability,
} from '../../standards/forest'
import {
  defaultForestCoefficients, sumAreas, type ForestInput, type ForestPhase, type ForestResult,
} from '../../calc/forest'

interface Props {
  value: ForestInput
  prefecture: string
  returnPeriodYears: number
  availableReturnPeriods: number[]
  result: ForestResult | null
  errors: string[]
  onChange: (v: ForestInput) => void
}

const PHASES: [ForestPhase, string][] = [['before', '開発前'], ['during', '開発中'], ['after', '開発後']]
const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'
const cellCls = 'w-[4.5rem] lg:w-20 border border-gray-300 rounded px-2 py-1 text-sm text-right'

function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      {children}
      {note && <span className="block text-xs text-gray-500 mt-1">{note}</span>}
    </label>
  )
}

function Num({ value, step, onChange }: { value: number; step: number; onChange: (n: number) => void }) {
  return (
    <NumberInput step={step} value={value} className={inputCls} onChange={onChange} />
  )
}

export function ForestForm({ value, prefecture, returnPeriodYears, availableReturnPeriods, result, errors, onChange }: Props) {
  const standard = FOREST_STANDARDS[prefecture]
  const set = <K extends keyof ForestInput>(key: K, v: ForestInput[K]) => onChange({ ...value, [key]: v })
  const setCell = (kind: 'areas' | 'coefficients', p: ForestPhase, k: ForestCover, n: number) =>
    set(kind, { ...value[kind], [p]: { ...value[kind][p], [k]: n } })
  const range = (k: ForestCover) => {
    const r = FOREST_RUNOFF[k][value.permeability]
    return r ? (r[0] === r[1] ? r[0].toFixed(1) : `${r[0].toFixed(1)}～${r[1].toFixed(1)}`) : '－'
  }

  const extra = result?.flood?.conditions.slice(1) ?? []

  return (
    <div className="space-y-6 border-t border-gray-200 pt-6">
      <div>
        <h3 className="text-sm font-semibold text-gray-700">林地開発許可基準の条件</h3>
        <p className="text-xs text-gray-500 mt-1">準拠: {standard.title}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="浸透能の区分" note="変更すると流出係数を既定値に戻します">
          <select value={value.permeability} className={inputCls}
            onChange={(e) => {
              const p = e.target.value as Permeability
              onChange({ ...value, permeability: p, coefficients: defaultForestCoefficients(p) })
            }}>
            {Object.entries(PERMEABILITY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>

      <div className="overflow-x-auto">
        <table className="stack-table text-sm [--cols:3]">
          <thead className="text-gray-600">
            <tr>
              <th rowSpan={2} className="text-left font-medium pr-4">地表状態</th>
              <th rowSpan={2} className="font-medium px-2 lg:px-3">基準の<br />流出係数</th>
              {PHASES.map(([p, l]) => <th key={p} colSpan={2} className="font-medium px-3">{l}</th>)}
            </tr>
            <tr>
              {PHASES.flatMap(([p]) => [
                <th key={`${p}a`} className="text-xs font-normal px-1">面積 (ha)</th>,
                <th key={`${p}f`} className="text-xs font-normal px-1">係数</th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {COVERS.map((k) => (
              <tr key={k}>
                <td className="pr-4 py-1 text-gray-700 lg:whitespace-nowrap max-md:font-medium max-md:col-span-2 max-md:self-start">{COVER_LABELS[k]}</td>
                <td data-label="基準の流出係数" className="px-2 lg:px-3 text-center text-gray-500 whitespace-nowrap">{range(k)}</td>
                {PHASES.flatMap(([p, l]) => [
                  <td key={`${p}a`} data-label={`${l} 面積`} className="px-1 py-1 max-md:row-start-2">
                    <NumberInput step={0.01} aria-label={`${l} ${COVER_LABELS[k]} 面積`} className={cellCls}
                      value={value.areas[p][k]} onChange={(n) => setCell('areas', p, k, n)} />
                  </td>,
                  <td key={`${p}f`} data-label={`${l} 係数`} className="px-1 py-1 max-md:row-start-3">
                    <NumberInput max={1} step={0.05} aria-label={`${l} ${COVER_LABELS[k]} 流出係数`} className={cellCls}
                      value={value.coefficients[p][k]} onChange={(n) => setCell('coefficients', p, k, n)} />
                  </td>,
                ])}
              </tr>
            ))}
            <tr className="border-t border-gray-300 font-medium">
              <td className="py-1 max-md:col-span-3">合計／平均</td>
              <td />
              {PHASES.flatMap(([p, l]) => [
                <td key={`${p}a`} data-label={`${l} 面積`} className="max-md:row-start-2 px-2 lg:px-3 text-right font-mono">{sumAreas(value.areas[p]).toFixed(3)}</td>,
                <td key={`${p}f`} data-label={`${l} 係数`} className="max-md:row-start-3 px-2 lg:px-3 text-right font-mono">{result ? result.runoff[p].toFixed(3) : '－'}</td>,
              ])}
            </tr>
          </tbody>
        </table>
        <p className="text-xs text-gray-500 mt-2">既定の係数は安全側（開発前は下限値、開発中・開発後は上限値）です。</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        <Field label="下流地点の流下能力 (m³/s)" note={`1/${returnPeriodYears} 年確率の放流量を流下能力まで絞る場合のみ。n 年確率でも判定する場合は、下の「水害の防止」に入力${standard.rules.channelSurvey ? '。断面から求める場合は「下流水路の流下能力」に入力' : ''}`}>
          <Num value={value.downstreamCapacityM3s} step={0.01} onChange={(n) => set('downstreamCapacityM3s', n)} />
        </Field>
        <Field label="下流地点の集水面積 (ha)">
          <Num value={value.downstreamAreaHa} step={0.1} onChange={(n) => set('downstreamAreaHa', n)} />
        </Field>
        {!standard.rules.downstreamByArea && (
          <Field label="下流地点の開発前流出係数">
            <Num value={value.downstreamRunoffC} step={0.05} onChange={(n) => set('downstreamRunoffC', n)} />
          </Field>
        )}
        <Field label="管理者との協議放流量 (m³/s)" note="ない場合は空欄">
          <Num value={value.agreedDischargeM3s} step={0.001} onChange={(n) => set('agreedDischargeM3s', n)} />
        </Field>
        <Field label="開発行為に係る区域面積 (ha)" note="空欄の場合は集水区域の全体">
          <Num value={value.developmentAreaHa} step={0.01} onChange={(n) => set('developmentAreaHa', n)} />
        </Field>
        <Field label="堆砂量を見込む年数 (年)">
          <Num value={value.sedimentYears} step={0.5} onChange={(n) => set('sedimentYears', n)} />
        </Field>
        <Field label="年間堆砂量 (m³/ha/年)">
          <select value={value.sedimentRate} onChange={(e) => set('sedimentRate', Number(e.target.value))} className={inputCls}>
            {SEDIMENT_RATES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="堤体の形式">
          <select value={value.damType} onChange={(e) => set('damType', e.target.value as DamType)} className={inputCls}>
            {Object.entries(DAM_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        {value.damType !== 'excavated' && (
          <Field label="余水吐の越流幅 (m)">
            <Num value={value.spillwayWidthM} step={0.1} onChange={(n) => set('spillwayWidthM', n)} />
          </Field>
        )}
      </div>

      {standard.rules.channelSurvey && (
        <ChannelsForm value={value.channels} riverSpecific={value.riverSpecific} survey={result?.channels ?? null}
          onChange={(channels) => set('channels', channels)} onRiverChange={(n) => set('riverSpecific', n)} />
      )}

      <FloodPointsForm
        value={value.floodPoints} prefecture={prefecture} planYears={returnPeriodYears} available={availableReturnPeriods}
        result={result?.flood ?? null} onChange={(floodPoints) => set('floodPoints', floodPoints)}
      />

      {errors.length > 0 && (
        <ul className="text-sm text-red-700 bg-red-50 rounded p-3 space-y-1">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      {result && (
        <div className="text-sm bg-blue-50 rounded p-4 space-y-1">
          <div>許容放流量 Qa: <strong>{result.allowableDischargeM3s.toFixed(3)} m³/s</strong>（{result.allowableBasis}による）</div>
          {extra.map((c) => (
            <div key={c.returnPeriodYears}>1/{c.returnPeriodYears} 年確率の許容放流量: <strong>{c.allowableM3s.toFixed(3)} m³/s</strong>（{c.basis}による）</div>
          ))}
          <div>洪水調節容量: <strong>{result.floodStorageM3.toLocaleString()} m³</strong> ＋ 堆砂量: <strong>{result.sedimentM3.toLocaleString()} m³</strong> ＝ 必要貯留量: <strong>{result.requiredStorageM3.toLocaleString()} m³</strong></div>
          {result.spillway && <div>余水吐の設計流量: <strong>{result.spillway.dischargeM3s.toFixed(3)} m³/s</strong>（越流水深 {result.spillway.headM.toFixed(2)} m）</div>}
        </div>
      )}
      {result && [...result.warnings, ...standard.notes].map((w) => (
        <p key={w} className="text-xs text-amber-800 bg-amber-50 rounded p-2">{w}</p>
      ))}
    </div>
  )
}
