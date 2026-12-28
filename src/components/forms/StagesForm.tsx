import { useState } from 'react'
import { NumberInput } from '../NumberInput'
import { MAX_STAGES, newStage, parseStageText, stageTable } from '../../calc/stages'
import type { PoolStage } from '../../types'

const inputCls = 'w-full border border-gray-300 rounded px-2 py-2 text-sm text-right'

// 不整形な池: 標高ごとの水面積の表
export function StagesForm({ value, errors, onChange }: { value: PoolStage[]; errors: string[]; onChange: (v: PoolStage[]) => void }) {
  const { rows } = stageTable(value)
  const [tooMany, setTooMany] = useState(0)          // 行数の上限を超えて貼り付けた行数
  const shown = value.length > 0 ? value : [newStage(), newStage()]
  const set = (i: number, patch: Partial<PoolStage>) => onChange(shown.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-medium text-gray-700">標高ごとの水面積</h3>
        <p className="text-xs text-gray-500 mt-1">
          最も低い標高を池底とします。設計水位以上（できれば天端）の標高まで入力してください。標高は T.P. でも、池底を 0 とした高さでもかまいません。
          小段は、同じ標高に面積の違う2行を入れます。Excel などの「標高・面積」の2列は、欄にまとめて貼り付けられます（最大{MAX_STAGES}行、今の表と入れ替わります）。
        </p>
      </div>
      <table className="w-full text-sm" onPaste={(e) => {
        const text = e.clipboardData.getData('text')
        if (!/[\t\n]/.test(text.trim())) return          // 1つの値はそのまま欄に入れる
        const pasted = parseStageText(text)
        if (pasted.length === 0) return
        e.preventDefault()
        setTooMany(pasted.length > MAX_STAGES ? pasted.length : 0)
        if (pasted.length > MAX_STAGES) return
        ;(document.activeElement as HTMLElement | null)?.blur()
        onChange(pasted)
      }}>
        <thead>
          <tr className="text-xs text-gray-500">
            <th className="font-normal text-left pb-1">標高 (m)</th>
            <th className="font-normal text-left pb-1 pl-2">水面積 (m²)</th>
            <th className="w-11" />
          </tr>
        </thead>
        <tbody>
          {shown.map((x, i) => (
            <tr key={i}>
              <td className="py-1">
                <input type="text" className={inputCls} aria-label={`標高 ${i + 1}行目`} value={x.elevation} maxLength={12}
                  onChange={(e) => set(i, { elevation: e.target.value })} />
              </td>
              <td className="py-1 pl-2">
                <NumberInput step={1} className={inputCls} aria-label={`水面積 ${i + 1}行目`} value={x.areaM2} onChange={(areaM2) => set(i, { areaM2 })} />
              </td>
              <td className="py-1 text-center">
                <button type="button" aria-label={`${i + 1}行目を削除`} className="min-h-11 w-11 text-gray-500 hover:text-red-600"
                  onClick={() => onChange(shown.filter((_, j) => j !== i))}>×</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length < MAX_STAGES && (
        <button type="button" className="min-h-11 px-3 border border-gray-300 rounded text-sm text-gray-700" onClick={() => onChange([...shown, newStage()])}>
          ＋ 行を追加
        </button>
      )}
      {tooMany > 0 && <p className="text-xs text-red-600">貼り付けた表は{tooMany}行あり、上限の{MAX_STAGES}行を超えるため、取り込んでいません。標高の間隔を広げてください。</p>}
      {errors.map((e) => <p key={e} className="text-xs text-red-600">{e}</p>)}
      {rows.length > 0 && (
        <table className="w-full text-xs font-mono text-right" aria-label="水位と容量">
          <thead>
            <tr className="text-gray-500 font-sans"><th className="font-normal">標高 (m)</th><th className="font-normal">池底から (m)</th><th className="font-normal">水面積 (m²)</th><th className="font-normal">容量 (m³)</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.elevationM.toFixed(2)}</td><td>{r.depthM.toFixed(2)}</td>
                <td>{r.areaM2.toLocaleString()}</td><td>{Math.round(r.volumeM3).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
