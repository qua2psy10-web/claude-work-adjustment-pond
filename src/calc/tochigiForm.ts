import type { AppState } from '../types'
import { DAM_TYPE_LABELS } from '../standards/forest'
import type { DischargeCalcResult } from './discharge'
import type { ForestDesign } from './forest'
import { depthForVolume, type StructureCalcResult } from './structure'

// 栃木県 林地開発許可申請の手引（令和8年10月）第6章 参考様式4「調整池計画諸元一覧表」

// 計算に出てこない項目。0 と空文字は未入力
export interface TochigiFormInput {
  pondName: string
  damHeightM: number
  crestWidthM: number
  irrigationM3: number           // 農業用水量
  screen: string
  // 掘込式の洪水吐。手引に設計流量の定めがなく計算していないため、別に検討した値を入力する
  spillwayFlowM3s: number
  spillwayHeadM: number
  spillwayShape: string
}

export const defaultTochigiForm = (): TochigiFormInput => ({
  pondName: '', damHeightM: 0, crestWidthM: 0, irrigationM3: 0, screen: '', spillwayFlowM3s: 0, spillwayHeadM: 0, spillwayShape: '',
})

export interface FormRow { item: string; unit: string; value: string; note: string }
export interface TochigiForm {
  pondName: string
  sections: { title: string; rows: FormRow[] }[]   // title が空の区分は、見出しの列を設けない
  missing: string[]
  warnings: string[]
}

const NONE = '－'
const num = (v: number, digits: number) => v.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const some = (v: number, digits: number) => (v > 0 ? num(v, digits) : '')

export function buildTochigiForm({ state, forest, structure, discharge }: {
  state: AppState; forest: ForestDesign; structure: StructureCalcResult | null; discharge: DischargeCalcResult | null
}): TochigiForm {
  const { tochigiForm: x, structureInput: pool, dischargeInput: outlet, basic } = state
  const { input, result: r } = forest
  const isDam = input.damType !== 'excavated'
  const sedimentDepth = structure && depthForVolume(pool, r.sedimentM3)
  // 調節容量は、設計した池の容量から堆積量と農業用水量を除いたもの
  const controlM3 = structure && Math.max(0, Math.floor(structure.actualVolumeM3 - r.sedimentM3 - x.irrigationM3 + 1e-6))
  const hasOrifice = outlet.type !== 'weir', hasWeir = outlet.type !== 'orifice'
  const s = r.spillway

  const sections: TochigiForm['sections'] = [
    { title: '', rows: [
      { item: '流域面積', unit: 'ha，km²', value: `${num(r.basinAreaHa, 3)} ha\n（${num(r.basinAreaHa / 100, 5)} km²）`, note: '' },
      { item: '流出係数', unit: '', value: num(r.designRunoff, 3), note: '開発中と開発後の大きい方' },
      { item: '洪水到達時間', unit: '分', value: num(r.concentrationTimeMin, 0), note: '' },
      { item: '比流量', unit: 'm³/s/km²', value: num((r.allowableDischargeM3s / r.basinAreaHa) * 100, 3), note: '許容放流量 ÷ 流域面積' },
      { item: '許容放流量', unit: 'm³/s', value: num(r.allowableDischargeM3s, 3), note: `${r.allowableBasis}による` },
    ] },
    { title: '堤体', rows: [
      { item: 'タイプ', unit: '', value: DAM_TYPE_LABELS[input.damType], note: '' },
      { item: '堤高', unit: 'm', value: isDam ? some(x.damHeightM, 2) : NONE, note: '' },
      { item: '堤頂幅', unit: 'm', value: isDam ? some(x.crestWidthM, 2) : NONE, note: '' },
      { item: '余裕高', unit: 'm', value: num(pool.freeboardM, 2), note: `必要 ${num(r.requiredFreeboardM, 2)} m` },
    ] },
    { title: '貯留部', rows: [
      { item: '計画水深', unit: 'm', value: structure ? num(pool.waterDepthM, 2) : '', note: '池底から設計水位まで（堆積深を含む）' },
      { item: '堆積深', unit: 'm', value: sedimentDepth === null ? '' : num(sedimentDepth, 2), note: '' },
      { item: '調節容量', unit: 'm³', value: controlM3 === null ? '' : num(controlM3, 0), note: `必要 ${num(r.floodStorageM3, 0)} m³（1/${basic.returnPeriodYears}年確率${r.flood ? 'ほか' : ''}）` },
      { item: '堆積量', unit: 'm³', value: num(r.sedimentM3, 0), note: `${num(r.sedimentAreaHa, 3)} ha × ${num(input.sedimentRate, 0)} m³/ha/年 × ${input.sedimentYears} 年` },
      { item: '農業用水量', unit: 'm³', value: x.irrigationM3 > 0 ? num(x.irrigationM3, 0) : NONE, note: '' },
    ] },
    { title: '放流\n施設', rows: [
      { item: '放流量', unit: 'm³/s', value: discharge ? num(discharge.totalDischargeM3s, 3) : '', note: '設計水深のとき' },
      { item: 'オリフィス形状', unit: 'cm', value: !hasOrifice ? NONE : outlet.orificeDiameterM > 0 ? `円形 φ${num(outlet.orificeDiameterM * 100, 1)}\n${outlet.orificeCount} 個` : '',
        note: hasWeir ? `越流堰 長さ ${num(outlet.weirLengthM, 2)} m${hasOrifice ? ' を併用' : ''}` : '' },
      { item: 'スクリーン形状', unit: 'mm', value: x.screen.trim(), note: '' },
    ] },
    { title: '洪水吐\n（余水吐）', rows: [
      { item: '計画流量', unit: 'm³/s', value: s ? num(s.dischargeM3s, 3) : some(x.spillwayFlowM3s, 3), note: s ? `1/${s.returnPeriod}年確率 × ${s.factor}` : '' },
      { item: '越流水深', unit: 'm', value: s ? num(s.headM, 3) : some(x.spillwayHeadM, 3), note: '' },
      { item: '越流形状', unit: 'm', value: s ? `長方形\n幅 ${num(input.spillwayWidthM, 2)}` : x.spillwayShape.trim(), note: '' },
    ] },
  ]

  const warnings: string[] = []
  if (controlM3 !== null && controlM3 < r.floodStorageM3) warnings.push('調節容量が必要な容量に足りません。③構造設計で池の寸法を見直してください。')
  if (discharge && !discharge.isDischargeOk) warnings.push('放流設備が判定を満たしていません。④放流設備を見直してください。')
  if (pool.freeboardM < r.requiredFreeboardM - 1e-9) warnings.push('余裕高が必要な値に足りません。③構造設計で見直してください。')
  if (x.irrigationM3 > 0) warnings.push('農業用水量は、調節容量から差し引いて記入するだけです。④の最高水位と放流量、計算書には見込んでいないため、別に検討してください。')

  return {
    pondName: x.pondName.trim(), sections, warnings,
    missing: [
      ...(x.pondName.trim() ? [] : ['調整池の名称']),
      ...sections.flatMap((g) => g.rows.filter((row) => row.value === '').map((row) => (g.title ? `${g.title.replace('\n', '')} ${row.item}` : row.item))),
    ],
  }
}
