import { NumberInput } from '../NumberInput'
import { CONCENTRATION_TIME_ERROR, MAX_CONCENTRATION_TIME_MIN, validConcentrationTime } from '../../calc/hydrology'
import type { BasicConditions, HydrologyInput, HydrologyResult } from '../../types'
import type { ForestDesign } from '../../calc/forest'
import type { GeneralDesign } from '../../calc/general'

interface Props {
  value: HydrologyInput
  basic: BasicConditions
  result: HydrologyResult | null
  forest: ForestDesign | null
  general: GeneralDesign | null
  onChange: (v: HydrologyInput) => void
}

function ResultRow({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="flex justify-between gap-3 items-center py-2 border-b border-gray-100 text-sm">
      <span className="text-gray-600">{label}</span>
      <span className="font-mono font-medium">{value} <span className="text-gray-400 text-xs">{unit}</span></span>
    </div>
  )
}

export function HydrologyForm({ value, basic, result, forest, general, onChange }: Props) {
  const isForest = basic.basis === 'forest'
  const runoffCoeff = (forest?.result.designRunoff ?? general?.result.runoff)?.toFixed(3) ?? '－'
  const design = forest?.result ?? general?.result
  const exact = general?.result.exact
  const plan1 = general?.result.plan1

  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold text-gray-700">水文計算</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className="space-y-4">
          <h3 className="text-sm font-medium text-gray-600">入力値</h3>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">到達時間 (分)</label>
            <NumberInput
              aria-label="到達時間 (分)"
              inputMode="numeric"
              min={1}
              max={MAX_CONCENTRATION_TIME_MIN}
              step={1}
              readOnly={isForest}
              value={value.concentrationTimeMin}
              onChange={(n) => onChange({ concentrationTimeMin: Math.round(n) })}
              className={`w-full border border-gray-300 rounded px-3 py-2 text-sm ${isForest ? 'bg-gray-50 text-gray-500' : ''}`}
            />
            {!isForest && !validConcentrationTime(value.concentrationTimeMin) && (
              <p className="text-sm text-red-600 mt-1">{CONCENTRATION_TIME_ERROR}</p>
            )}
            {isForest && <p className="text-xs text-gray-500 mt-1">流域面積から基準の単位時間表により自動設定</p>}
          </div>
          <div className="text-sm text-gray-500 space-y-1 bg-gray-50 rounded p-3">
            <div>流域面積: <strong>{basic.basinAreaHa.toFixed(3)} ha</strong></div>
            <div>流出係数 C: <strong>{runoffCoeff}</strong></div>
            <div>確率年: <strong>{basic.returnPeriodYears} 年</strong></div>
            <div>許容放流量: <strong>{isForest || plan1 ? basic.allowableDischargeM3s.toFixed(3) : basic.allowableDischargeM3s} m³/s</strong></div>
          </div>
        </div>
        <div className="space-y-4">
          <h3 className="text-sm font-medium text-gray-600">計算結果</h3>
          {result ? (
            <div className="bg-blue-50 rounded p-4">
              <ResultRow label={exact ? '最大降雨強度 r' : '降雨強度 r'} value={result.rainfallIntensityMmhr.toFixed(1)} unit="mm/hr" />
              <ResultRow label="計画流出量 Q" value={result.peakFlowM3s.toFixed(3)} unit="m³/s" />
              {(exact?.infiltration || exact?.onsite || exact?.gravel) && <ResultRow label="調整池への最大流入量（流出抑制後）" value={exact.peakInflowM3s.toFixed(3)} unit="m³/s" />}
              {plan1 && <ResultRow label="1ha当たりの必要洪水調節容量" value={plan1.area.rate.toLocaleString()} unit="m³/ha" />}
              {exact && <ResultRow label="最大放流量" value={exact.routing.maxOutflowM3s.toFixed(3)} unit="m³/s" />}
              {forest && <ResultRow label="開発前ピーク流量 Q0" value={forest.result.peakBeforeM3s.toFixed(3)} unit="m³/s" />}
              {design && (
                <>
                  <ResultRow label="洪水調節容量" value={design.floodStorageM3.toLocaleString()} unit="m³" />
                  <ResultRow label="設計堆砂量" value={design.sedimentM3.toLocaleString()} unit="m³" />
                </>
              )}
              <ResultRow label="必要貯留量 V" value={result.requiredStorageM3.toLocaleString()} unit="m³" />
              {!plan1 && <ResultRow label={exact ? '最高水位となる時刻' : '臨界継続時間'} value={String(result.criticalDurationMin)} unit="分" />}
            </div>
          ) : (
            <div className="text-sm text-gray-400 bg-gray-50 rounded p-4">
              基本条件を入力すると自動計算されます
            </div>
          )}
          {design?.warnings.map((w) => (
            <p key={w} className="text-xs text-amber-800 bg-amber-50 rounded p-2">{w}</p>
          ))}
        </div>
      </div>
    </div>
  )
}
