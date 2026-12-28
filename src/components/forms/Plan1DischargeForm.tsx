import { ORIFICE_COEFF_DEFAULT, type GeneralInput } from '../../calc/general'
import { orificeSize } from '../../calc/orifice'
import type { Plan1Result } from '../../calc/plan1'
import { Num, ShapeSelect } from './ExactDischargeForm'

// 雨水排水計画その１の放流設備。計画高水位での放流量で判定する
export function Plan1DischargeForm({ value, plan1, waterDepthM, onChange }: {
  value: GeneralInput; plan1: Plan1Result; waterDepthM: number; onChange: (v: GeneralInput) => void
}) {
  const set = (patch: Partial<GeneralInput>) => onChange({ ...value, ...patch })
  const { orifice: o } = plan1
  const depthOk = waterDepthM > 0
  const ok = depthOk && plan1.maxOutflowM3s <= plan1.allowableM3s + 1e-9
  const rows: [string, string][] = [
    ['オリフィス', `${orificeSize(o)} m × ${o.count} 個`],
    ['オリフィス敷高（設計堆砂面、池底から）', `${o.sillM.toFixed(2)} m`],
    ['計画高水位（設計水深）', `${waterDepthM.toFixed(2)} m`],
    ['計画高水位での放流量', `${plan1.maxOutflowM3s.toFixed(3)} m³/s`],
    ['許容放流量', `${plan1.allowableM3s.toFixed(3)} m³/s`],
  ]
  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold text-gray-700">放流設備設計（雨水排水計画その1）</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className="space-y-4">
          <ShapeSelect label="オリフィスの形状" value={value.orificeShape} onChange={(orificeShape) => set({ orificeShape })} />
          {value.orificeShape === 'circle' ? (
            <Num label="オリフィスの内径 D (m)" step={0.01} value={value.orificeDiameterM} onChange={(n) => set({ orificeDiameterM: n })} />
          ) : (
            <>
              <Num label="オリフィスの幅 b (m)" step={0.01} value={value.orificeWidthM} onChange={(n) => set({ orificeWidthM: n })} />
              <Num label="オリフィスの高さ d (m)" step={0.01} value={value.orificeHeightM} onChange={(n) => set({ orificeHeightM: n })} />
            </>
          )}
          <Num label="個数" step={1} value={value.orificeCount} onChange={(n) => set({ orificeCount: n })} />
          <Num label="流量係数 C" step={0.05} value={value.orificeCoeff} onChange={(n) => set({ orificeCoeff: n })} />
          <div className="text-xs text-gray-500 bg-gray-50 rounded p-3 space-y-1">
            <p>寸法が空欄の場合は、計画高水位での放流量が許容放流量以下となる最大の正方形（円形では内径）を 1mm 単位で自動設定します。</p>
            <p>流量係数は 0.6～0.8（様式-4）。空欄の場合は {ORIFICE_COEFF_DEFAULT} とします。</p>
          </div>
        </div>
        <div className={`rounded p-4 self-start ${ok ? 'bg-green-50' : 'bg-red-50'}`}>
          <div className={`text-sm font-semibold mb-3 ${ok ? 'text-green-700' : 'text-red-600'}`}>{!depthOk ? '③構造設計で設計水深を入力してください' : ok ? '✓ 放流量 OK' : '✗ 放流量超過'}</div>
          <div className="space-y-1 text-sm">
            {rows.map(([label, v]) => (
              <div key={label} className="flex justify-between gap-3">
                <span className="text-gray-600">{label}</span><span className="font-mono text-right">{v}</span>
              </div>
            ))}
          </div>
          {plan1.warnings.map((w) => <p key={w} className="text-xs text-amber-700 mt-3">{w}</p>)}
        </div>
      </div>
    </div>
  )
}
