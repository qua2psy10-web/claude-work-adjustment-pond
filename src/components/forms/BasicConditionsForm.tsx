import { NumberInput } from '../NumberInput'
import type { BasicConditions, DesignBasis } from '../../types'
import { CustomRainfallForm } from './CustomRainfallForm'
import { effectiveRegion, planPeriods } from '../../standards/customRainfall'
import { GENERAL_STANDARDS } from '../../standards/general'
import { prefectureStandards } from '../../standards/ibaraki'
import type { PrefectureStandard } from '../../standards/index'

interface Props {
  value: BasicConditions
  standard: PrefectureStandard
  plan1AllowableM3s?: number       // 雨水排水計画その１で面積から決まる許容放流量
  isArticle10?: boolean            // 茨城県の技術基準 第10条。下流の流過能力を入力する
  onChange: (v: BasicConditions) => void
}

export function BasicConditionsForm({ value, standard, plan1AllowableM3s, isArticle10, onChange }: Props) {
  const set = <K extends keyof BasicConditions>(key: K, v: BasicConditions[K]) =>
    onChange({ ...value, [key]: v })

  const isForest = value.basis === 'forest'
  const standardReturnPeriod = GENERAL_STANDARDS[value.prefecture]?.standardReturnPeriod
  const returnPeriods = planPeriods(value)
  const noFormula = !returnPeriods.includes(value.returnPeriodYears)

  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold text-gray-700">基本条件</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">案件名</label>
          <input
            type="text"
            value={value.projectName}
            onChange={(e) => set('projectName', e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
            placeholder="例: ○○団地調整池設計"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="basis">適用基準</label>
          <select
            id="basis"
            value={value.basis}
            onChange={(e) => set('basis', e.target.value as DesignBasis)}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
          >
            <option value="general" disabled={!!standard.forestOnly}>{GENERAL_STANDARDS[value.prefecture]?.basisLabel ?? '防災調整池（対応していません）'}</option>
            <option value="forest">林地開発許可（森林法）</option>
          </select>
          {standard.forestOnly && <p className="text-xs text-amber-800 bg-amber-50 rounded p-2 mt-1">{standard.forestOnly}</p>}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">都道府県</label>
          <select
            value={value.prefecture}
            onChange={(e) => set('prefecture', e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
          >
            {Object.entries(prefectureStandards).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="return-period">計画確率年 (年)</label>
          <select
            id="return-period"
            value={value.returnPeriodYears}
            onChange={(e) => set('returnPeriodYears', Number(e.target.value))}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
          >
            {noFormula && <option value={value.returnPeriodYears}>{value.returnPeriodYears}年（降雨強度式がありません）</option>}
            {returnPeriods.map((y) => (
              <option key={y} value={y}>
                {y}年{isForest ? (y === 50 ? '（管理者協議による）' : '') : y === standardReturnPeriod ? '（県の標準）' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="rainfall-region">降雨強度式の地域</label>
          <select
            id="rainfall-region"
            value={value.rainfallRegion}
            onChange={(e) => set('rainfallRegion', e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
          >
            {Object.entries(standard.rainfall.regions).map(([k, r]) => (
              <option key={k} value={k}>{r.name}</option>
            ))}
          </select>
          <p className="text-xs text-gray-500 mt-1">出典: {standard.rainfall.source}</p>
          {effectiveRegion(value)?.notes?.map((n) => (
            <p key={n} className="text-xs text-amber-800 bg-amber-50 rounded p-2 mt-1">{n}</p>
          ))}
        </div>
        <div className="sm:col-span-2">
          <CustomRainfallForm basic={value} onChange={(v) => set('customRainfall', v)} />
        </div>
        {!isForest && plan1AllowableM3s !== undefined && (
          <div className="text-sm">
            <span className="block font-medium text-gray-700 mb-1">許容放流量 (m³/s)</span>
            <span className="block bg-gray-50 rounded px-3 py-2">{plan1AllowableM3s > 0 ? plan1AllowableM3s.toFixed(3) : '－'}</span>
            <span className="block text-xs text-gray-500 mt-1">雨水排水計画その1では 0.025 m³/s/ha × 流域面積 とします</span>
          </div>
        )}
        {!isForest && plan1AllowableM3s === undefined && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="allowable">{isArticle10 ? '下流の流過能力 Qc (m³/s)' : '許容放流量 (m³/s)'}</label>
            <NumberInput
              id="allowable"
              step={0.001}
              value={value.allowableDischargeM3s}
              onChange={(n) => set('allowableDischargeM3s', n)}
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
            />
            {isArticle10 && <p className="text-xs text-gray-500 mt-1">下流の水路や河川が流せる流量のうち、最も小さい値。1/{value.returnPeriodYears}年の許容放流量は開発前のピーク流量から自動で決めます</p>}
          </div>
        )}
      </div>
    </div>
  )
}
