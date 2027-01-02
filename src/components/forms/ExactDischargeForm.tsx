import { NumberInput } from '../NumberInput'
import { ORIFICE_COEFF_DEFAULT, type ExactResult, type GeneralInput } from '../../calc/general'
import {
  MAX_UPPER_ORIFICES, ORIFICE_SHAPE_LABELS, newUpperOrifice, orificeSize, stageDischarge,
  type OrificeShape, type UpperOrificeInput,
} from '../../calc/orifice'
import type { DischargeCalcResult } from '../../calc/discharge'

interface Props {
  value: GeneralInput
  exact: ExactResult
  result: DischargeCalcResult | null
  waterDepthM: number
  allowableDischargeM3s: number
  isArticle10?: boolean
  onChange: (v: GeneralInput) => void
}

const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'

export function Num({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (n: number) => void }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      <NumberInput step={step} className={inputCls} value={value} onChange={onChange} />
    </label>
  )
}

export function ShapeSelect({ label, value, onChange }: { label: string; value: OrificeShape; onChange: (s: OrificeShape) => void }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value as OrificeShape)}>
        {Object.entries(ORIFICE_SHAPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  )
}

// 厳密計算法の放流設備。放流量は貯留追跡計算の結果で判定する
export function ExactDischargeForm({ value, exact, result, waterDepthM, allowableDischargeM3s, isArticle10, onChange }: Props) {
  const { orifices, routing, periods } = exact
  const upper = value.upperOrifices
  const set = (patch: Partial<GeneralInput>) => onChange({ ...value, ...patch })
  const setUpper = (i: number, patch: Partial<UpperOrificeInput>) =>
    set({ upperOrifices: upper.map((u, j) => (j === i ? { ...u, ...patch } : u)) })
  const ok = result?.isDischargeOk ?? false
  const { governing } = exact
  const depthOk = governing.highWaterDepthM <= waterDepthM + 0.005
  const multi = orifices.length > 1
  const usesCircle = value.orificeShape === 'circle' || upper.some((u) => u.shape === 'circle')
  const stages = orifices.flatMap((o): [string, string][] => {
    const size = `${orificeSize(o)} m × ${o.count} 個`
    if (!multi) return [['オリフィス', size], ['オリフィス敷高（池底から）', `${o.sillM.toFixed(2)} m`]]
    return [
      [`${o.stage}段目`, size],
      [`　敷高 ${o.sillM.toFixed(2)} m／最高水位時`, `${stageDischarge(o, exact.highWaterDepthM).toFixed(3)} m³/s`],
    ]
  })
  const rows: [string, string][] = [
    ...(orifices.length > 0 ? stages : [['オリフィス', '－']] as [string, string][]),
    ['最大放流量', `${routing.maxOutflowM3s.toFixed(3)} m³/s`],
    ['許容放流量', `${Number(allowableDischargeM3s.toFixed(3))} m³/s`],
    ['設計堆砂面（池底から）', `${exact.sedimentDepthM.toFixed(2)} m`],
    [`最高水位（${governing === periods[0] ? '' : `1/${governing.returnPeriodYears} 年、`}池底から）`, `${governing.highWaterDepthM.toFixed(2)} m`],
    ['設計水深', `${waterDepthM.toFixed(2)} m`],
  ]

  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold text-gray-700">放流設備設計（{isArticle10 ? '第10条' : '厳密計算法'}）</h2>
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

          {upper.map((u, i) => {
            const name = `${i + 2}段目`
            return (
              <div key={i} className="border border-gray-200 rounded p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-gray-700">{name}のオリフィス</span>
                  <button type="button" aria-label={`${name} 削除`} className="text-xs text-red-600 pointer-coarse:min-h-11 pointer-coarse:px-2"
                    onClick={() => set({ upperOrifices: upper.filter((_, j) => j !== i) })}>削除</button>
                </div>
                <Num label={`${name} 敷高（池底から）(m)`} step={0.1} value={u.sillM} onChange={(n) => setUpper(i, { sillM: n })} />
                <ShapeSelect label={`${name} 形状`} value={u.shape} onChange={(shape) => setUpper(i, { shape })} />
                {u.shape === 'circle' ? (
                  <Num label={`${name} 内径 D (m)`} step={0.01} value={u.diameterM} onChange={(n) => setUpper(i, { diameterM: n })} />
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <Num label={`${name} 幅 b (m)`} step={0.01} value={u.widthM} onChange={(n) => setUpper(i, { widthM: n })} />
                    <Num label={`${name} 高さ d (m)`} step={0.01} value={u.heightM} onChange={(n) => setUpper(i, { heightM: n })} />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <Num label={`${name} 個数`} step={1} value={u.count} onChange={(n) => setUpper(i, { count: n })} />
                  <Num label={`${name} 流量係数 C`} step={0.05} value={u.coeff} onChange={(n) => setUpper(i, { coeff: n })} />
                </div>
              </div>
            )
          })}
          {upper.length < MAX_UPPER_ORIFICES && (
            <button type="button" className="text-sm text-blue-600 pointer-coarse:min-h-11 max-md:w-full max-md:min-h-11 max-md:border max-md:border-blue-300 max-md:rounded"
              onClick={() => set({ upperOrifices: [...upper, newUpperOrifice()] })}>＋ 上の段のオリフィスを追加</button>
          )}

          <div className="text-xs text-gray-500 bg-gray-50 rounded p-3 space-y-1">
            <p>寸法が空欄の場合は、最大放流量が許容放流量以下となる最大の正方形（円形では内径）を 1mm 単位で自動設定します。</p>
            <p>流量係数は通常 0.60～0.80、ベルマウス付きは 0.85～0.95（{isArticle10 ? '千葉県の手引の解説 5-5 を参考' : '手引の解説 5-5'}）。空欄の場合は {ORIFICE_COEFF_DEFAULT} とします。</p>
            <p>オリフィスの敷高は、池底にたまる堆砂量の上面とします。</p>
            {isArticle10 && (
              <>
                <p>1段目は、下流の流過能力まで調節する確率年（通常 1/3 年）の洪水を、これだけで調節できる寸法にします。</p>
                <p>2段目の敷高と寸法は、空欄のとき自動設定します。敷高は1段目だけで調節したときの最高水位、寸法は計画確率年と間の確率年で開発前のピーク流量以下となる最大の値です。</p>
                {upper.length === 0 && periods.length > 1 && <p className="text-amber-700">1段だけで計算しています。2段目を追加すると、必要貯留量が減る場合があります。</p>}
              </>
            )}
            {!isArticle10 && upper.length > 0 && <p>2段目以上は寸法と敷高を入力してください。自動設定するのは1段目だけで、全段の合計が許容放流量以下となる寸法にします。</p>}
            {!isArticle10 && periods.length > 1 && (
              <p>自動設定では、判定するすべての確率年で許容放流量以下となる寸法にします。短い確率年の許容放流量で1段目が小さくなり、必要貯留量が増えるときは、その確率年の最高水位より高い位置に2段目を設けると、大きい降雨のときだけ放流量が増え、必要貯留量が減る場合があります。</p>
            )}
            {usesCircle && <p>{isArticle10 ? '県の資料' : '手引'}には円形の式がないため、水位が低い範囲は、矩形の式{isArticle10 ? '' : '（5-8）'}を円の幅に合わせて積分した式で計算します。採用の可否を管理者と確認してください。</p>}
          </div>
        </div>
        <div className={`rounded p-4 self-start ${ok ? 'bg-green-50' : 'bg-red-50'}`}>
          <div className={`text-sm font-semibold mb-3 ${ok ? 'text-green-700' : 'text-red-600'}`}>
            {!result ? '③構造設計で設計水深を入力してください' : orifices.length === 0 ? '✓ 最大流入量が許容放流量以下のため、洪水調節は不要です' : ok ? '✓ 放流量 OK' : '✗ 放流量超過'}
          </div>
          <div className="space-y-1 text-sm">
            {rows.map(([label, v], i) => (
              <div key={i} className="flex justify-between gap-3">
                <span className="text-gray-600">{label}</span>
                <span className="font-mono text-right">{v}</span>
              </div>
            ))}
          </div>
          {periods.length > 1 && (
            <table className="w-full text-xs mt-4 border-t border-gray-300">
              <caption className="text-left text-sm font-semibold text-gray-700 pt-3 pb-1">確率年ごとの判定</caption>
              <thead className="text-gray-600">
                <tr>
                  <th className="text-left font-normal py-1">確率年</th>
                  <th className="text-right font-normal">最大放流量<br />(m³/s)</th>
                  <th className="text-right font-normal">許容放流量<br />(m³/s)</th>
                  <th className="text-right font-normal">最高水位<br />(m)</th>
                  <th className="text-right font-normal">判定</th>
                </tr>
              </thead>
              <tbody className="font-mono text-right">
                {periods.map((x) => (
                  <tr key={x.returnPeriodYears}>
                    <td className="text-left py-0.5">1/{x.returnPeriodYears}</td>
                    <td>{x.routing.maxOutflowM3s.toFixed(3)}</td>
                    <td>{x.allowableM3s.toFixed(3)}</td>
                    <td>{x.highWaterDepthM.toFixed(2)}</td>
                    <td className={x.ok ? 'text-green-700' : 'text-red-600 font-semibold'}>{x.ok ? 'OK' : 'NG'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {exact.middle.length > 0 && (
            <div className="text-xs mt-4 border-t border-gray-300 pt-3">
              <p className="text-sm font-semibold text-gray-700">間の確率年の確認</p>
              <p className="text-gray-600 mb-1">最大放流量 ／ 開発前のピーク流量 (m³/s)</p>
              {[...exact.middle].reverse().map((x) => (
                <div key={x.returnPeriodYears} className="flex justify-between gap-3 font-mono">
                  <span>1/{x.returnPeriodYears}</span>
                  <span>{x.routing.maxOutflowM3s.toFixed(3)} ／ {x.allowableM3s.toFixed(3)}</span>
                  <span className={x.ok ? 'text-green-700' : 'text-red-600 font-semibold'}>{x.ok ? 'OK' : '超過'}</span>
                </div>
              ))}
            </div>
          )}
          {!depthOk && (
            <p className="text-xs text-red-600 mt-3">最高水位が設計水深を超えています。③構造設計で池の寸法を見直してください。</p>
          )}
          {exact.orificeWarnings.map((w) => <p key={w} className="text-xs text-amber-700 mt-3">{w}</p>)}
        </div>
      </div>
    </div>
  )
}
