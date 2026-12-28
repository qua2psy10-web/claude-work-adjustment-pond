import { NumberInput } from '../NumberInput'
import type { DischargeInput, DischargeType } from '../../types'
import type { DischargeCalcResult } from '../../calc/discharge'

interface Props {
  value: DischargeInput
  result: DischargeCalcResult | null
  waterDepthM: number
  orificeSillM: number
  allowableDischargeM3s: number
  onChange: (v: DischargeInput) => void
}

export function DischargeForm({ value, result, waterDepthM, orificeSillM, allowableDischargeM3s, onChange }: Props) {
  const set = <K extends keyof DischargeInput>(key: K, v: DischargeInput[K]) =>
    onChange({ ...value, [key]: v })

  const release = result?.release
  const totalOk = result?.designDepthOk ?? result?.isDischargeOk
  // 設計水深を超えた水位での放流量の超過は、水位超過の結果なので「水位超過」とする
  const levelOnly = totalOk && release?.checks.every((c) => c.dischargeOk || !c.levelOk)
  const multi = release && release.checks.length > 1
  const min = release?.minOrificeM ?? null, max = release?.maxOrificeM ?? null
  const sized = value.type === 'orifice' && release !== undefined
  const range = min !== null && max !== null && min <= max

  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold text-gray-700">放流設備設計</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">設備種別</label>
            <select value={value.type} onChange={(e) => set('type', e.target.value as DischargeType)}
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm">
              <option value="orifice">オリフィス</option>
              <option value="weir">越流堰</option>
              <option value="both">オリフィス + 越流堰</option>
            </select>
          </div>
          {(value.type === 'orifice' || value.type === 'both') && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">孔径 (m)</label>
                <NumberInput min={0.05} step={0.01} value={value.orificeDiameterM}
                  onChange={(n) => set('orificeDiameterM', n || 0.2)}
                  className="w-full border border-gray-300 rounded px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">個数</label>
                <NumberInput aria-label="個数" min={1} step={1} value={value.orificeCount}
                  onChange={(n) => set('orificeCount', Math.round(n) || 1)}
                  className="w-full border border-gray-300 rounded px-3 py-2 text-sm" />
              </div>
            </>
          )}
          {(value.type === 'weir' || value.type === 'both') && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">越流長 (m)</label>
              <NumberInput min={0.1} step={0.1} value={value.weirLengthM}
                onChange={(n) => set('weirLengthM', n || 1.0)}
                className="w-full border border-gray-300 rounded px-3 py-2 text-sm" />
            </div>
          )}
          <div className="text-sm text-gray-500 bg-gray-50 rounded p-3 space-y-1">
            <div>設計水深: <strong>{waterDepthM} m</strong></div>
            {value.type !== 'weir' && (
              <div>オリフィス敷高（設計堆砂面、池底から）: <strong>{orificeSillM.toFixed(2)} m</strong></div>
            )}
            <div>許容放流量: <strong>{Number(allowableDischargeM3s.toFixed(3))} m³/s</strong></div>
            {(value.type === 'weir' || value.type === 'both') && (
              <div className="text-xs text-amber-600">※ 越流水頭 = 設計水深 × 10%（堰天端を設計水位の90%位置と仮定）</div>
            )}
          </div>
        </div>
        <div className="space-y-4">
          {!result && (
            <div className="text-sm text-gray-500 bg-gray-50 rounded p-4">①～③の入力（設計水深など）がそろうと、放流量を判定します。</div>
          )}
          {result && (
            <div className={`rounded p-4 ${result.isDischargeOk ? 'bg-green-50' : 'bg-red-50'}`}>
              <div className={`text-sm font-semibold mb-3 ${result.isDischargeOk ? 'text-green-700' : 'text-red-600'}`}>
                {result.isDischargeOk ? '✓ 放流量 OK' : levelOnly ? '✗ 水位超過' : '✗ 放流量超過'}
              </div>
              <div className="space-y-1 text-sm">
                {(value.type === 'orifice' || value.type === 'both') && (
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-600">オリフィス放流量</span>
                    <span className="font-mono">{result.orificeDischargeM3s.toFixed(3)} m³/s</span>
                  </div>
                )}
                {(value.type === 'weir' || value.type === 'both') && (
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-600">越流堰放流量</span>
                    <span className="font-mono">{result.weirDischargeM3s.toFixed(3)} m³/s</span>
                  </div>
                )}
                <hr className="my-1" />
                <div className="flex justify-between gap-3 font-semibold">
                  <span className="text-gray-700">合計放流量</span>
                  <span className={`font-mono ${totalOk ? 'text-green-700' : 'text-red-600'}`}>
                    {result.totalDischargeM3s.toFixed(3)} m³/s
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-600">許容放流量</span>
                  <span className="font-mono">{Number(allowableDischargeM3s.toFixed(3))} m³/s</span>
                </div>
              </div>
              {release && (
                <>
                  <table className="w-full text-xs mt-4 border-t border-gray-300">
                    <caption className="text-left text-sm font-semibold text-gray-700 pt-3 pb-1">{multi ? '確率年ごとの判定（水害の防止）' : '最高水位の判定'}</caption>
                    <thead className="text-gray-600">
                      <tr>
                        <th className="text-left font-normal py-1">確率年</th>
                        <th className="text-right font-normal">放流量<br />(m³/s)</th>
                        <th className="text-right font-normal">許容放流量<br />(m³/s)</th>
                        <th className="text-right font-normal">最高水位<br />(m)</th>
                        <th className="text-right font-normal">判定</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono text-right">
                      {release.checks.map(({ condition: c, outflowM3s, levelM, dischargeOk, levelOk }) => (
                        <tr key={c.returnPeriodYears}>
                          <td className="text-left py-0.5">1/{c.returnPeriodYears}</td>
                          <td className={dischargeOk ? '' : 'text-red-600'}>{outflowM3s.toFixed(3)}</td>
                          <td>{c.allowableM3s.toFixed(3)}</td>
                          <td className={levelOk ? '' : 'text-red-600'}>{levelM.toFixed(2)}</td>
                          <td className={dischargeOk && levelOk ? 'text-green-700' : 'text-red-600 font-semibold'}>{dischargeOk && levelOk ? 'OK' : 'NG'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="text-xs text-gray-600 mt-2">この池と放流設備で、その確率年の雨を調節したときの最高水位と放流量です。上の合計放流量は、設計水深のときの値です。</p>
                  {sized && range && (
                    <p className="text-xs text-gray-600 mt-1">この池で使える孔径の範囲: <strong>{min === max ? min.toFixed(3) : `${min.toFixed(3)} ～ ${max.toFixed(3)}`} m</strong></p>
                  )}
                  {sized && !range && (
                    <p className="text-xs text-red-600 mt-2">この池の寸法では、放流量と最高水位の両方を満たす孔径がありません。③構造設計で池を大きくしてください。</p>
                  )}
                  {release.checks.some((c) => !c.levelOk) && (!sized || range) && (
                    <p className="text-xs text-red-600 mt-2">最高水位が設計水深を超えています。放流設備が小さいと、池にためる量が増えます。放流設備を大きくするか、③構造設計で池を大きくしてください。</p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
