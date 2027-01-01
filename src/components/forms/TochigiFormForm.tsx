import { NumberInput } from '../NumberInput'
import type { TochigiForm, TochigiFormInput } from '../../calc/tochigiForm'
import { TochigiFormPDF } from '../../pdf/TochigiFormPDF'
import { cls, Field, FormOutput, Grid, Section } from './formParts'

interface Props {
  value: TochigiFormInput
  projectName: string
  form: TochigiForm | null
  isDam: boolean
  totalDepthM: number | null
  onChange: (v: TochigiFormInput) => void
}

type KeysOf<T> = { [K in keyof TochigiFormInput]: TochigiFormInput[K] extends T ? K : never }[keyof TochigiFormInput]

export function TochigiFormForm({ value: x, projectName, form, isDam, totalDepthM, onChange }: Props) {
  const text = (key: KeysOf<string>, label: string, placeholder: string) => (
    <Field label={label}><input className={cls} maxLength={40} placeholder={placeholder} value={x[key]} onChange={(e) => onChange({ ...x, [key]: e.target.value })} /></Field>
  )
  const number = (key: KeysOf<number>, label: string, step: number, note?: string) => (
    <Field label={label} note={note}><NumberInput className={cls} step={step} value={x[key]} onChange={(n) => onChange({ ...x, [key]: n })} /></Field>
  )
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-gray-700">栃木県の様式（参考様式4　調整池計画諸元一覧表）</h2>
        <p className="text-xs text-gray-500 mt-1">
          面積、容量、オリフィスなどの欄は、①～④の計算結果から自動で記入します。ここでは、計算に出てこない項目を入力します。
          様式には調整池2つ分の列があります。この案件の調整池は左の列に記入し、右の列は空欄で出力します。
        </p>
      </div>
      <Section title="計算に出てこない項目">
        <Grid>
          {text('pondName', '調整池の名称', '例: 1号調整池')}
          {text('screen', 'スクリーンの形状 (mm)', '例: φ9 目開き 50')}
          {isDam && number('damHeightM', '堤高 (m)', 0.1, totalDepthM === null ? undefined : `参考: 池底から天端まで ${totalDepthM.toFixed(2)} m`)}
          {isDam && number('crestWidthM', '堤頂幅 (m)', 0.1)}
          {number('irrigationM3', '農業用水量 (m³)', 1, '空欄の場合は「－」と記入します')}
        </Grid>
      </Section>
      {!isDam && (
        <Section title="洪水吐（余水吐）">
          <p className="text-xs text-gray-500">掘込式の余水吐は、手引に設計流量の定めがないため計算していません。別に検討した値があれば入力してください。</p>
          <Grid>
            {number('spillwayFlowM3s', '計画流量 (m³/s)', 0.001)}
            {number('spillwayHeadM', '越流水深 (m)', 0.01)}
            {text('spillwayShape', '越流形状 (m)', '例: 幅 3.00')}
          </Grid>
        </Section>
      )}
      <FormOutput
        ready={form !== null} contents="参考様式4　調整池計画諸元一覧表"
        warnings={form?.warnings ?? []} missing={form?.missing ?? []}
        filePrefix="栃木県様式" projectName={projectName}
        create={() => <TochigiFormPDF projectName={projectName} form={form!} />}
      />
    </div>
  )
}
