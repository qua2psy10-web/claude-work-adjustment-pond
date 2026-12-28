import { useState, type ReactNode } from 'react'
import { pdf } from '@react-pdf/renderer'
import { NumberInput } from '../NumberInput'
import {
  MAX_LAND_USE, MAX_SECTIONS, MAX_TESTS, formNames, newLandUse, newSection, newTest, type ChibaForms, type ChibaFormsInput,
} from '../../calc/chibaForms'
import { ChibaFormsPDF } from '../../pdf/ChibaFormsPDF'
import { projectFileName } from '../../project'

interface Props {
  value: ChibaFormsInput
  projectName: string
  forms: ChibaForms | null
  isPlan1: boolean             // 雨水排水計画その1で計算している
  isDam: boolean
  returnPeriods: number[]
  onChange: (v: ChibaFormsInput) => void
}

const cls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'
type KeysOf<T> = { [K in keyof ChibaFormsInput]: ChibaFormsInput[K] extends T ? K : never }[keyof ChibaFormsInput]
type TextKey = Exclude<KeysOf<string>, 'directKind' | 'policy' | 'qcBasis' | 'completedSediment' | 'onsiteType'>

function Field({ label, note, wide, children }: { label: string; note?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`block ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      {children}
      {note && <span className="block text-xs text-gray-500 mt-1">{note}</span>}
    </label>
  )
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="sm:border border-gray-200 rounded max-sm:border-t max-sm:pt-4 sm:p-4 space-y-4">
    <h3 className="text-sm font-semibold text-gray-700">{title}</h3>
    {children}
  </section>
)
const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{children}</div>

interface Column<T> { key: keyof T & string; label: string; step?: number }

// 行を増減できる表。狭い画面では1行ずつカードで表示する
function RowsInput<T extends object>({ name, rows, columns, create, max, addLabel, onChange }: {
  name: string; rows: T[]; columns: Column<T>[]; create: () => T; max: number; addLabel: string; onChange: (rows: T[]) => void
}) {
  const set = (i: number, key: keyof T, v: unknown) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)))
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end border-b border-gray-100 pb-3">
          {columns.map((c) => {
            const v = r[c.key]
            const label = `${name}${i + 1} ${c.label}`
            return (
              <label key={c.key} className="block">
                <span className="block text-xs text-gray-600 mb-1">{c.label}</span>
                {typeof v === 'number'
                  ? <NumberInput className={cls} step={c.step ?? 0.01} aria-label={label} value={v} onChange={(n) => set(i, c.key, n)} />
                  : <input className={cls} aria-label={label} value={String(v)} onChange={(e) => set(i, c.key, e.target.value)} />}
              </label>
            )
          })}
          <button type="button" aria-label={`${name}${i + 1} 削除`} className="text-xs text-red-600 pb-2.5 text-left pointer-coarse:min-h-11"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}>削除</button>
        </div>
      ))}
      {rows.length < max && (
        <button type="button" className="text-sm text-blue-600 pointer-coarse:min-h-11 max-md:w-full max-md:min-h-11 max-md:border max-md:border-blue-300 max-md:rounded"
          onClick={() => onChange([...rows, create()])}>＋ {addLabel}</button>
      )}
    </div>
  )
}

export function ChibaFormsForm({ value: x, projectName, forms, isPlan1, isDam, returnPeriods, onChange }: Props) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  // 入力した内容を消さないよう、行の削除と同時に入力中の文字も捨てる
  const [rowsKey, setRowsKey] = useState(0)
  const set = <K extends keyof ChibaFormsInput>(key: K, v: ChibaFormsInput[K]) => onChange({ ...x, [key]: v })
  const setRows = <K extends 'landUse' | 'sections' | 'tests'>(key: K, v: ChibaFormsInput[K]) => {
    if (v.length !== x[key].length) setRowsKey((k) => k + 1)
    set(key, v)
  }
  const text = (key: TextKey, label: string, o: { note?: string; placeholder?: string; wide?: boolean; type?: string } = {}) => (
    <Field label={label} note={o.note} wide={o.wide}>
      <input className={cls} type={o.type ?? 'text'} placeholder={o.placeholder} value={x[key]} onChange={(e) => set(key, e.target.value)} />
    </Field>
  )
  const area = (key: TextKey, label: string, placeholder: string) => (
    <Field label={label} wide>
      <textarea className={cls} rows={5} placeholder={placeholder} value={x[key]} onChange={(e) => set(key, e.target.value)} />
    </Field>
  )
  const number = (key: KeysOf<number>, label: string, step: number, note?: string) => (
    <Field label={label} note={note}><NumberInput className={cls} step={step} value={x[key]} onChange={(n) => set(key, n)} /></Field>
  )
  const select = <K extends 'directKind' | 'policy' | 'qcBasis' | 'completedSediment' | 'onsiteType'>(key: K, label: string, options: [ChibaFormsInput[K], string][], note?: string) => (
    <Field label={label} note={note}>
      <select className={cls} value={x[key]} onChange={(e) => set(key, e.target.value as ChibaFormsInput[K])}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </Field>
  )

  const download = async () => {
    if (!forms) return
    setBusy(true)
    setFailed(false)
    try {
      const blob = await pdf(<ChibaFormsPDF projectName={projectName} input={x} forms={forms} />).toBlob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `千葉県様式_${projectFileName(projectName).replace(/\.json$/, '.pdf')}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      console.error(e)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-gray-700">千葉県の様式（雨水排水計画 様式-1～8）</h2>
        <p className="text-xs text-gray-500 mt-1">
          面積、容量、オリフィス、浸透施設などの欄は、①～④の計算結果から自動で記入します。ここでは、計算に出てこない項目を入力します。
          空欄のままの項目は、様式でも空欄になります。
        </p>
      </div>

      <Section title="様式-1　開発計画の概要">
        <Grid>
          {text('purpose', '開発の目的', { placeholder: '例: 住宅地の開発' })}
          {text('developer', '開発事業者名')}
          {text('periodFrom', '施工期間（開始）', { placeholder: '例: 令和8年4月' })}
          {text('periodTo', '施工期間（終了）', { placeholder: '例: 令和9年3月' })}
          {text('company', '設計担当者 会社名')}
          {text('department', '設計担当者 所属')}
          {text('designer', '設計担当者 氏名')}
          {text('tel', '設計担当者 電話番号', { type: 'tel' })}
          {text('email', '設計担当者 メールアドレス')}
          {text('address', '開発地区所在地')}
          {text('river', '放流先河川名')}
          {text('riverManager', '放流先河川の管理者')}
          {text('channel', '放流先水路名')}
          {text('channelManager', '放流先水路の管理者')}
        </Grid>
        <div>
          <p className="text-sm font-medium text-gray-700 mb-2">開発前の地目別面積 (ha)</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {([['forest', '山林原野'], ['field', '田畑'], ['residential', '宅地'], ['other', 'その他'], ['public', '公共用地']] as const).map(([k, l]) => (
              <label key={k} className="block">
                <span className="block text-xs text-gray-600 mb-1">{l}</span>
                <NumberInput className={cls} step={0.01} aria-label={`開発前 ${l}`} value={x.before[k]} onChange={(n) => set('before', { ...x.before, [k]: n })} />
              </label>
            ))}
          </div>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-700 mb-2">開発後の土地利用別面積</p>
          <RowsInput key={`u${rowsKey}`} name="土地利用" rows={x.landUse} max={MAX_LAND_USE} create={() => newLandUse()} addLabel="土地利用を追加"
            columns={[{ key: 'name', label: '土地利用' }, { key: 'areaHa', label: '面積 (ha)' }, { key: 'imperviousHa', label: '不浸透面積 (ha)' }]}
            onChange={(v) => setRows('landUse', v)} />
        </div>
        {area('overview', '雨水排水計画の概要', '例: 開発地区の流末に調整池を整備する。')}
      </Section>

      <Section title={isPlan1 ? '様式-2　方針と前提条件' : '様式-2・3　方針と前提条件'}>
        {isPlan1 && <p className="text-xs text-gray-500">①で雨水排水計画その1を選んでいるため、様式-2はその1に○をつけ、様式-3は省略します。</p>}
        <Grid>
          {!isPlan1 && select('policy', '雨水排水計画の方針', [['plan2', '雨水排水計画その2'], ['temporary', '暫定調整池']])}
          {select('directKind', '直接流出域の有無', [['', '選択してください'], ['none', 'なし'], ['unaltered', 'あり（改変なし）'], ['altered', 'あり（改変あり）']], '調整池を通らずに下流へ流れる区域')}
          {number('directHa', '直接流出域面積 (ha)', 0.01, '①の流域面積に含まない区域の面積')}
          {number('outsideHa', '地区外流入面積 (ha)', 0.01, '①の流域面積のうち、開発地区の外から流入する面積')}
          {!isPlan1 && select('qcBasis', '許容放流比流量の考え方', [['', '選択してください'], ['minimum', '地域毎の下限値を使用'], ['capacity', '放流先河川の流下能力から算定']], '流下能力から算定する場合は様式-3も作成します')}
          <Field label="放流先河川の計画規模" note={`河川の計画降雨による流出量の比流量に使用${isPlan1 ? '（調整池を計画する場合は省略できます）' : ''}`}>
            <select className={cls} value={x.riverYears} onChange={(e) => set('riverYears', Number(e.target.value))}>
              <option value={0}>選択してください</option>
              {[...(x.riverYears === 0 || returnPeriods.includes(x.riverYears) ? [] : [x.riverYears]), ...returnPeriods].map((y) => <option key={y} value={y}>1/{y} 年</option>)}
            </select>
          </Field>
        </Grid>
        {!isPlan1 && x.qcBasis === 'capacity' && (
          <>
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">放流先河川の断面（様式-3）</p>
              <RowsInput key={`s${rowsKey}`} name="断面" rows={x.sections} max={MAX_SECTIONS} create={newSection} addLabel="断面を追加"
                columns={[
                  { key: 'name', label: '断面番号' }, { key: 'widthM', label: '川幅 B (m)' }, { key: 'areaM2', label: '断面積 A (m²)' }, { key: 'perimeterM', label: '潤辺長 P (m)' },
                  { key: 'slopeInv', label: '河床勾配 1/n の n', step: 10 }, { key: 'roughness', label: '粗度係数 n', step: 0.001 }, { key: 'basinKm2', label: '流域面積 (km²)' },
                ]}
                onChange={(v) => setRows('sections', v)} />
            </div>
            <Grid>
              {number('channelLengthM', '流路延長 L (m)', 10, '開発区域から排水先河川の合流点まで')}
              {number('velocityMs', '洪水流出速度 V (m/s)', 0.1, '勾配 1/100 以上: 3.5、1/100～1/200: 3.0、1/200 以下: 2.1')}
              {number('inletMin', '斜面流入時間 t1 (分)', 1, '5～10 分')}
            </Grid>
          </>
        )}
      </Section>

      <Section title={isPlan1 ? '様式-4・5(2)　調整池' : '様式-5　調整池'}>
        <Grid>
          {text('pondName', '調整池名称')}
          {text('bedTp', '調整池底の標高 (TP.m)', { placeholder: '例: 14.50', note: 'HWL、天端高、オリフィス敷高などの標高はこの値から求めます。負の値も入力できます' })}
          {isDam && text('foundationTp', '基礎地盤の標高 (TP.m)', { placeholder: '例: 13.50', note: '堤体高 ＝ 天端高 － 基礎地盤の標高' })}
          {isDam && number('crestWidthM', '堤体の天端幅 (m)', 0.1)}
          {select('completedSediment', '完成後の設計堆積土砂量', [['completed', '15 m³/ha（毎年清掃を行う場合）'], ['park', '1.5 m³/ha（公園・駐車場等に利用する場合）']], '①で完成後の堆砂量を選んでいる場合は、その値を記入します')}
        </Grid>
      </Section>

      {forms?.form6 && (
        <Section title="様式-6　浸透施設">
          <Grid>
            {text('directZone', '土地利用の名称（調整池へ直接流入する区域）', { placeholder: '例: 宅地' })}
            {text('gravelZone', '土地利用の名称（砕石空隙貯留の集水区域）', { placeholder: '例: 商業施設' })}
          </Grid>
          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">現地浸透試験の結果</p>
            <RowsInput key={`t${rowsKey}`} name="試験" rows={x.tests} max={MAX_TESTS} create={newTest} addLabel="試験箇所を追加"
              columns={[{ key: 'facility', label: '浸透試験施設' }, { key: 'headM', label: '湛水水深 h (m)' }, { key: 'specificM2', label: '比浸透量 K (m²)', step: 0.001 }, { key: 'finalM3h', label: '終期浸透量 Q (m³/h)', step: 0.001 }]}
              onChange={(v) => setRows('tests', v)} />
          </div>
        </Section>
      )}

      {forms?.form7 && (
        <Section title="様式-7　オンサイト貯留施設">
          <Grid>
            {text('onsiteName', '貯留施設名称')}
            {text('onsiteChannel', '貯留施設の放流先水路')}
            {text('onsiteSource', '集水区域の土地利用', { placeholder: '例: 建物の屋根、駐車場' })}
            {text('onsitePlace', '貯留場所の土地利用', { placeholder: '例: 駐車場' })}
            {select('onsiteType', '貯留部の構造形式', [['', '選択してください'], ['bank', '小堤'], ['excavated', '小掘込'], ['underground', '地下貯留']], '小堤の場合だけ、洪水吐きの欄を計算して記入します')}
            {text('onsiteGroundTp', '貯留部の地盤高 (TP.m)', { placeholder: '例: 18.20' })}
          </Grid>
        </Section>
      )}

      <Section title="様式-8　維持管理計画">
        {area('managers', '管理者', '例: 調整池は市に移管する予定である。')}
        {area('maintenance', '維持管理のための方策', '例: 管理に必要な図書を市に引き継ぐ。管理要領案は別紙のとおりとする。')}
      </Section>

      {!forms && <p className="text-sm text-amber-700 bg-amber-50 rounded p-3">①基本条件と③構造設計を入力すると、様式を出力できます。</p>}
      {forms && (
        <div className="bg-gray-50 rounded p-4 space-y-3 text-sm">
          <p className="text-gray-700">作成する様式: {formNames(forms).join('、')}</p>
          {forms.warnings.length > 0 && (
            <ul className="text-amber-700 list-disc pl-5 space-y-1">{forms.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          )}
          {forms.missing.length > 0 && (
            <div className="text-gray-600">
              <p className="font-medium">空欄で出力される項目</p>
              <ul className="list-disc pl-5 space-y-1">{forms.missing.map((m) => <li key={m.form}>{m.form}: {m.items.join('、')}</li>)}</ul>
            </div>
          )}
        </div>
      )}
      {failed && <p className="text-sm text-red-600">PDFを作成できませんでした。通信状態を確認して、もう一度お試しください。</p>}
      <button type="button" disabled={!forms || busy} onClick={download}
        className="w-full py-3 rounded text-white font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 transition-colors">
        {busy ? 'PDF生成中...' : '様式PDFをダウンロード'}
      </button>
    </div>
  )
}
