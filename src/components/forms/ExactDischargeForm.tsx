import { NumberInput } from '../NumberInput'
import { ORIFICE_COEFF_DEFAULT, type ExactResult, type GeneralInput } from '../../calc/general'
import type { DischargeCalcResult } from '../../calc/discharge'

interface Props {
  value: GeneralInput
  exact: ExactResult
  result: DischargeCalcResult | null
  waterDepthM: number
  allowableDischargeM3s: number
  onChange: (v: GeneralInput) => void
}

const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'

type OrificeKey = 'orificeWidthM' | 'orificeHeightM' | 'orificeCount' | 'orificeCoeff'

const FIELDS: { key: OrificeKey; label: string; step: number }[] = [
  { key: 'orificeWidthM', label: 'オリフィスの幅 b (m)', step: 0.01 },
  { key: 'orificeHeightM', label: 'オリフィスの高さ d (m)', step: 0.01 },
  { key: 'orificeCount', label: '個数', step: 1 },
  { key: 'orificeCoeff', label: '流量係数 C', step: 0.05 },
]

// 厳密計算法の放流設備。放流量は貯留追跡計算の結果で判定する
export function ExactDischargeForm({ value, exact, result, waterDepthM, allowableDischargeM3s, onChange }: Props) {
  const { orifice, routing } = exact
  const ok = result?.isDischargeOk ?? false
  const depthOk = exact.highWaterDepthM <= waterDepthM + 0.005
  const rows: [string, string][] = [
    ['オリフィス', orifice ? `${orifice.widthM.toFixed(3)} × ${orifice.heightM.toFixed(3)} m × ${orifice.count} 個` : '－'],
    ['最大放流量', `${routing.maxOutflowM3s.toFixed(3)} m³/s`],
    ['許容放流量', `${Number(allowableDischargeM3s.toFixed(3))} m³/s`],
    ['オリフィス敷高（池底から）', `${exact.sedimentDepthM.toFixed(2)} m`],
    ['最高水位（池底から）', `${exact.highWaterDepthM.toFixed(2)} m`],
    ['設計水深', `${waterDepthM.toFixed(2)} m`],
  ]

  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold text-gray-700">放流設備設計（厳密計算法）</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className="space-y-4">
          {FIELDS.map(({ key, label, step }) => (
            <label key={key} className="block">
              <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
              <NumberInput step={step} className={inputCls} value={value[key]}
                onChange={(n) => onChange({ ...value, [key]: n })} />
            </label>
          ))}
          <div className="text-xs text-gray-500 bg-gray-50 rounded p-3 space-y-1">
            <p>幅か高さが空欄の場合は、最大放流量が許容放流量以下となる最大の正方形を 1mm 単位で自動設定します。</p>
            <p>流量係数は通常 0.60～0.80、ベルマウス付きは 0.85～0.95（手引の解説 5-5）。空欄の場合は {ORIFICE_COEFF_DEFAULT} とします。</p>
            <p>オリフィスの敷高は、池底にたまる堆砂量の上面とします。</p>
          </div>
        </div>
        <div className={`rounded p-4 self-start ${ok ? 'bg-green-50' : 'bg-red-50'}`}>
          <div className={`text-sm font-semibold mb-3 ${ok ? 'text-green-700' : 'text-red-600'}`}>
            {!orifice ? '✓ 最大流入量が許容放流量以下のため、洪水調節は不要です' : ok ? '✓ 放流量 OK' : '✗ 放流量超過'}
          </div>
          <div className="space-y-1 text-sm">
            {rows.map(([label, v]) => (
              <div key={label} className="flex justify-between gap-3">
                <span className="text-gray-600">{label}</span>
                <span className="font-mono">{v}</span>
              </div>
            ))}
          </div>
          {!depthOk && (
            <p className="text-xs text-red-600 mt-3">最高水位が設計水深を超えています。③構造設計で池の寸法を見直してください。</p>
          )}
        </div>
      </div>
    </div>
  )
}
