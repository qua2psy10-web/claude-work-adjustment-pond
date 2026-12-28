import { NumberInput } from '../NumberInput'
import { INVERT_SIDE_LABELS, type DischargeWorks, type InvertSide, type WorksInput } from '../../drawings/works'

interface Props {
  value: WorksInput
  works: DischargeWorks
  canCalcOutlet: boolean     // 放流管の口径を計算する欄がある県
  onChange: (v: WorksInput) => void
}

const inputCls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'

type NumberKey = 'wallM' | 'chamberLengthM' | 'chamberWidthM' | 'orificeGapM'

// 図面だけに使う寸法。空欄のものは仮の値で描き、欄に薄く示す
export function WorksForm({ value, works, canCalcOutlet, onChange }: Props) {
  const several = works.openings.filter((o) => o.count > 1)
  const fields: { key: NumberKey; label: string; assumed: number }[] = [
    { key: 'wallM', label: '壁厚・底版厚 (m)', assumed: works.wallM },
    { key: 'chamberLengthM', label: 'ますの内寸 流れ方向 (m)', assumed: works.chamberLengthM },
    { key: 'chamberWidthM', label: 'ますの内寸 幅 (m)', assumed: works.chamberWidthM },
    ...(several.length > 0 ? [{ key: 'orificeGapM' as const, label: 'オリフィスどうしの間隔 (m)', assumed: several[0].gapM }] : []),
  ]
  return (
    <div className="space-y-4 bg-gray-50 rounded p-4">
      <p className="text-xs text-gray-600">
        次の寸法は図面だけに使います。容量や放流量の計算には影響しません。空欄のものは、薄く示した仮の値で描きます。
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {fields.map(({ key, label, assumed }) => (
          <label key={key} className="block">
            <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
            <NumberInput step={0.05} className={`${inputCls} bg-white`} placeholder={`仮 ${assumed.toFixed(2)}`}
              value={value[key]} onChange={(n) => onChange({ ...value, [key]: n })} />
          </label>
        ))}
        {works.outlet ? (
          <>
            <label className="block">
              <span className="block text-sm font-medium text-gray-700 mb-1">放流管の管底高（ますの位置）</span>
              <select className={`${inputCls} bg-white`} value={value.invertSide}
                onChange={(e) => onChange({ ...value, invertSide: e.target.value as InvertSide })}>
                {Object.entries(INVERT_SIDE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            {value.invertSide !== 'auto' && (
              <label className="block">
                <span className="block text-sm font-medium text-gray-700 mb-1">池底と管底の高低差 (m)</span>
                <NumberInput step={0.05} className={`${inputCls} bg-white`} placeholder="0（池底と同じ）"
                  value={value.invertM} onChange={(n) => onChange({ ...value, invertM: n })} />
              </label>
            )}
          </>
        ) : canCalcOutlet && (
          <p className="text-xs text-gray-500 self-end">放流管の管底高は、放流管の口径を計算すると入力できます。</p>
        )}
      </div>
    </div>
  )
}
