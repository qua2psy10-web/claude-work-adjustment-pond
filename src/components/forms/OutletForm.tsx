import { NumberInput } from '../NumberInput'
import type { OutletStandard } from '../../standards/general'
import { ROUGHNESS_DEFAULT, type OutletInput, type OutletResult } from '../../calc/outlet'

interface Props {
  value: OutletInput
  result: OutletResult | null
  standard: OutletStandard
  hasSpillway: boolean
  onChange: (v: OutletInput) => void
}

const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'

type NumberKey = 'slopeInv' | 'roughness' | 'lengthM' | 'diameterMm'
const fieldsOf = (s: OutletStandard): { key: NumberKey; label: string; step: number; note: string }[] => [
  { key: 'slopeInv', label: '管の勾配 1/n の n', step: 10, note: '例: 1/330 なら 330。空欄の場合は放流管を計算しません' },
  { key: 'roughness', label: '粗度係数', step: 0.001, note: `空欄の場合は ${ROUGHNESS_DEFAULT}（${s.roughnessNote}）` },
  ...(s.byLength ? [{ key: 'lengthM' as const, label: '管長 (m)', step: 1, note: s.minDiameterNote }] : []),
  { key: 'diameterMm', label: '採用する内径 (mm)', step: 50, note: '空欄の場合は、条件を満たす最小の呼び径（ヒューム管）' },
]

export function OutletForm({ value, result, standard, hasSpillway, onChange }: Props) {
  const rows: [string, string][] = result ? [
    ['設計流量', `${result.flowM3s.toFixed(3)} m³/s`],
    ['必要な内径', `${result.requiredM.toFixed(3)} m`],
    ...(result.minDiameterMm > 0 ? [['最小管径', `${result.minDiameterMm.toLocaleString()} mm`] as [string, string]] : []),
    ['採用する内径', `φ${result.diameterMm} mm`],
    ['水深', result.flow ? `${result.flow.depthM.toFixed(3)} m（内径の ${(result.flow.depthRatio * 100).toFixed(0)} %）` : '－'],
    ['流水断面積の割合', result.flow ? `${(result.flow.areaRatio * 100).toFixed(0)} %（75 % 以下）` : '－'],
    ['流速', result.flow ? `${result.flow.velocityMs.toFixed(2)} m/s` : '－'],
  ] : []

  return (
    <div className="space-y-4 border-t border-gray-200 pt-6 mt-6">
      <h3 className="text-sm font-semibold text-gray-700">放流管の口径（{standard.source}）</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className="space-y-4">
          {fieldsOf(standard).map(({ key, label, step, note }) => (
            <label key={key} className="block">
              <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
              <NumberInput step={step} className={inputCls} value={value[key]} onChange={(n) => onChange({ ...value, [key]: n })} />
              <span className="block text-xs text-gray-500 mt-1">{note}</span>
            </label>
          ))}
          {hasSpillway && standard.shaftSpillway && (
            <label className="flex items-center gap-2 pointer-coarse:min-h-11 text-sm text-gray-700">
              <input type="checkbox" checked={value.shaftSpillway} onChange={(e) => onChange({ ...value, shaftSpillway: e.target.checked })} />
              立坑型洪水吐きとし、その設計流量も放流管で流す
            </label>
          )}
        </div>
        {result ? (
          <div className={`rounded p-4 self-start ${result.ok ? 'bg-green-50' : 'bg-red-50'}`}>
            <div className={`text-sm font-semibold mb-3 ${result.ok ? 'text-green-700' : 'text-red-600'}`}>
              {result.ok ? '✓ 放流管の口径 OK' : '✗ 放流管の口径不足'}
            </div>
            <div className="space-y-1 text-sm">
              {rows.map(([label, v]) => (
                <div key={label} className="flex justify-between gap-3">
                  <span className="text-gray-600">{label}</span>
                  <span className="font-mono">{v}</span>
                </div>
              ))}
            </div>
            {result.diameterMm < result.minDiameterMm && <p className="text-xs text-red-600 mt-3">維持管理のための最小管径を下回っています。</p>}
            {!result.flow && <p className="text-xs text-red-600 mt-3">この内径では自由水面を保って流せません。</p>}
          </div>
        ) : (
          <div className="text-sm text-gray-400 bg-gray-50 rounded p-4 self-start">管の勾配を入力すると計算されます</div>
        )}
      </div>
    </div>
  )
}
