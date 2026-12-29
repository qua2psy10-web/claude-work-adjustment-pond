import { NumberInput } from '../NumberInput'
import { StagesForm } from './StagesForm'
import { poolErrors, stageRows } from '../../calc/stages'
import { calcPoolArea } from '../../calc/structure'
import type { StructureInput, PoolShape, SlopeLiningType } from '../../types'
import type { StructureCalcResult } from '../../calc/structure'
import { CHECK_LABELS, type CheckStatus, type GeneralChecks, type StandardCheck } from '../../calc/general'

interface Props {
  value: StructureInput
  result: StructureCalcResult | null
  requiredStorageM3: number
  requiredFreeboardM?: number
  checks?: GeneralChecks
  onChange: (v: StructureInput) => void
}

const CHECK_COLORS: Record<CheckStatus, string> = {
  ok: 'text-green-700', ng: 'text-red-600', unconfirmed: 'text-amber-700', none: 'text-gray-600',
}

function CheckNote({ check }: { check: StandardCheck }) {
  return (
    <p className={`text-xs mt-1 ${CHECK_COLORS[check.status]}`}>
      <strong>{check.status === 'ng' ? '基準を満たしていません' : CHECK_LABELS[check.status]}</strong>
      {check.required !== '－' && `　必要: ${check.required}`}　{check.note}
    </p>
  )
}

export function StructureForm({ value, result, requiredStorageM3, requiredFreeboardM, checks, onChange }: Props) {
  const set = <K extends keyof StructureInput>(key: K, v: StructureInput[K]) =>
    onChange({ ...value, [key]: v })
  const irregular = value.shape === 'irregular'
  const errors = poolErrors(value)
  const bottom = irregular ? stageRows(value)[0] : undefined

  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold text-gray-700">構造設計</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">断面形状</label>
            <select value={value.shape} onChange={(e) => set('shape', e.target.value as PoolShape)}
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm">
              <option value="rectangular">矩形</option>
              <option value="trapezoidal">台形</option>
              <option value="irregular">不整形（標高ごとの面積）</option>
            </select>
          </div>
          {irregular ? <StagesForm value={value.stages} errors={errors} onChange={(stages) => set('stages', stages)} /> : (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">池底幅 (m)</label>
                <NumberInput min={0.5} step={0.1} value={value.bottomWidthM}
                  onChange={(n) => set('bottomWidthM', n || 0)}
                  className="w-full border border-gray-300 rounded px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">池長 (m)</label>
                <NumberInput min={1} step={0.5} value={value.poolLengthM}
                  onChange={(n) => set('poolLengthM', n || 0)}
                  className="w-full border border-gray-300 rounded px-3 py-2 text-sm" />
              </div>
            </>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">設計水深 (m)</label>
            <NumberInput min={0.1} step={0.1} value={value.waterDepthM}
              onChange={(n) => set('waterDepthM', n || 0)}
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm" />
            {bottom && value.waterDepthM > 0 && (
              <p className="text-xs text-gray-500 mt-1">
                池底 {bottom.elevationM.toFixed(2)} m、設計水位 {(bottom.elevationM + value.waterDepthM).toFixed(2)} m
              </p>
            )}
          </div>
          {value.shape !== 'rectangular' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">法面勾配 (1:n)</label>
              <NumberInput min={irregular ? 0 : 0.5} step={0.1} value={value.slopeRatio} aria-label="法面勾配 (1:n)"
                onChange={(n) => set('slopeRatio', irregular ? n : n || 1.5)}
                className="w-full border border-gray-300 rounded px-3 py-2 text-sm" />
              {irregular && <p className="text-xs text-gray-500 mt-1">最も急な所の勾配。基準との比較だけに使い、容量は上の表から求めます。直壁なら空欄にします。</p>}
              {checks && <CheckNote check={checks.slope} />}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">護岸種別</label>
            <select value={value.lining} onChange={(e) => set('lining', e.target.value as SlopeLiningType)}
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm">
              <option value="concrete">コンクリート張り</option>
              <option value="stone">石張り</option>
              <option value="block">コンクリートブロック</option>
              <option value="grass">芝張り</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">余裕高 (m)</label>
            <NumberInput min={0.1} step={0.05} value={value.freeboardM}
              onChange={(n) => set('freeboardM', n || 0.3)}
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm" />
            {checks && <CheckNote check={checks.freeboard} />}
            {requiredFreeboardM !== undefined && (
              <p className={`text-xs mt-1 ${value.freeboardM >= requiredFreeboardM - 1e-9 ? 'text-green-700' : 'text-red-600'}`}>
                計画高水位から天端まで {requiredFreeboardM.toFixed(2)} m 以上必要
              </p>
            )}
          </div>
        </div>
        <div className="space-y-4">
          {result && (
            <div className={`rounded p-4 ${result.isCapacityOk ? 'bg-green-50' : 'bg-red-50'}`}>
              <div className={`text-sm font-semibold mb-3 ${result.isCapacityOk ? 'text-green-700' : 'text-red-600'}`}>
                {result.isCapacityOk ? '✓ 容量 OK' : '✗ 容量不足'}
              </div>
              <div className="space-y-1 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-gray-600">必要貯留量</span>
                  <span className="font-mono">{requiredStorageM3.toLocaleString()} m³</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-600">実容量</span>
                  <span className={`font-mono ${result.isCapacityOk ? 'text-green-700' : 'text-red-600'}`}>
                    {result.actualVolumeM3.toLocaleString()} m³
                  </span>
                </div>
                <hr className="my-1" />
                <div className="flex justify-between gap-3">
                  <span className="text-gray-600">設計水深</span>
                  <span className="font-mono">{result.waterDepthM} m</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-600">全深（余裕高含む）</span>
                  <span className="font-mono">{result.totalDepthM} m</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-600">{irregular ? '設計水位の水面積' : '設計水位での水面幅'}</span>
                  <span className="font-mono">{irregular ? `${Math.round(calcPoolArea(value)).toLocaleString()} m²` : `${result.topWidthM} m`}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
