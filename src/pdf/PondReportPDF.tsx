import {
  Document, Page, Text, View, StyleSheet, Font,
} from '@react-pdf/renderer'
import type { AppState, HydrologyResult } from '../types'
import { calcPoolArea, depthForVolume, type StructureCalcResult } from '../calc/structure'
import { isIrregular, poolErrors, stageRows } from '../calc/stages'
import type { DischargeCalcResult } from '../calc/discharge'
import type { OutletResult } from '../calc/outlet'
import { OutletSection } from './OutletSection'
import { prefectureStandards } from '../standards/ibaraki'
import { calcRainfallIntensity, calcPeakFlow, storageAt } from '../calc/hydrology'
import { customRainfallWarnings, effectiveRegion, formulaText } from '../standards/customRainfall'
import { DAM_TYPE_LABELS, FOREST_STANDARDS } from '../standards/forest'
import { GENERAL_STANDARDS } from '../standards/general'
import { CHECK_LABELS, storageOf, type GeneralDesign } from '../calc/general'
import type { ForestDesign } from '../calc/forest'
import type { ProjectDrawings } from '../drawings'
import { XYChart } from './charts'
import { StageCurvePage, StageVolumeTable, SummaryPage } from './SummarySections'
import { DrawingPages, DrawingPdf } from './DrawingPages'
import { CHANNEL_TITLE, ChannelPage, floodTitle, ForestBasinPage, ForestFloodPage, ForestSpillwaySection, ReleaseSection } from './ForestSections'
import { GeneralBasinPage, GeneralStructureSection } from './GeneralSections'
import { ORIFICE_SHAPE_LABELS, orificeSize } from '../calc/orifice'
import { Plan1DischargeSection, Plan1StorageBody } from './Plan1Sections'
import { ARTICLE10_TITLE, Article10Page } from './Article10Section'
import { ExactCharts, ExactMiniCharts, ExactDischargeSection, ExactStorageBody, PeriodsPage, GravelPage, InfiltrationPage, OnsitePage, AppendixPages, appendixTables, gravelSection, onsiteSection, orificeRows, orificeTypeLabel } from './ExactSections'

// Noto Sans JP（publicディレクトリにバンドル）で日本語フォントを登録
const base = import.meta.env.BASE_URL.replace(/\/$/, '')
Font.register({
  family: 'NotoSansJP',
  fonts: [
    { src: `${base}/fonts/NotoSansJP-Regular.ttf`, fontWeight: 'normal' },
    { src: `${base}/fonts/NotoSansJP-Bold.ttf`, fontWeight: 'bold' },
  ],
})

// 和文を文字単位で折り返す（空文字を挟み、改行位置に「-」が付くのを防ぐ）。欧文・数値は分割しない
Font.registerHyphenationCallback((word) =>
  /[\u3000-\u9fff\uff00-\uffef]/.test(word)
    ? (word.match(/[!-~]+|[^!-~]/gu) ?? [word]).flatMap((c) => [c, ''])
    : [word],
)

// FORUM8「調整池・調節池の計算」出力例に準拠したスタイル
export const styles = StyleSheet.create({
  // 表紙（枠なし・中央寄せ）
  coverPage: { padding: 60, fontSize: 11, fontFamily: 'NotoSansJP', color: '#000' },
  coverTitle: { fontSize: 20, textAlign: 'center', marginTop: 150, lineHeight: 1.8 },
  coverMid: { fontSize: 14, textAlign: 'center', marginTop: 90 },
  coverSub: { fontSize: 13, textAlign: 'center', marginTop: 100, lineHeight: 1.9 },
  coverDate: { fontSize: 11, textAlign: 'center', marginTop: 60 },

  // 本文ページ（全面枠＋右上ページ番号）
  page: {
    paddingTop: 46, paddingBottom: 44, paddingHorizontal: 52,
    fontSize: 9, fontFamily: 'NotoSansJP', color: '#000', lineHeight: 1.5,
  },
  frame: {
    position: 'absolute', top: 30, bottom: 30, left: 36, right: 36,
    borderWidth: 1, borderColor: '#000',
  },
  pageNo: { position: 'absolute', top: 16, right: 44, fontSize: 9 },

  chapterTitle: { fontSize: 12, fontWeight: 'bold', marginBottom: 8 },
  sectionTitle: { fontSize: 10.5, fontWeight: 'bold', marginTop: 10, marginBottom: 6 },
  clause: { fontSize: 9, marginTop: 10, marginBottom: 4 },

  // 罫線表（黒罫・FORUM8風）
  table: { borderWidth: 1, borderColor: '#000', marginBottom: 4 },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#000' },
  rowLast: { flexDirection: 'row' },
  // 名称／値 2列表
  kvLabel: { width: 130, paddingVertical: 3, paddingHorizontal: 5, borderRightWidth: 0.5, borderRightColor: '#000' },
  kvValue: { flex: 1, paddingVertical: 3, paddingHorizontal: 5 },
  // 項目・単位・数値・備考 4列表
  hCell: { paddingVertical: 3, paddingHorizontal: 4, textAlign: 'center', fontWeight: 'bold' },
  cItem: { flex: 2.4, paddingVertical: 3, paddingHorizontal: 5, borderRightWidth: 0.5, borderRightColor: '#000' },
  cUnit: { flex: 0.8, paddingVertical: 3, paddingHorizontal: 4, textAlign: 'center', borderRightWidth: 0.5, borderRightColor: '#000' },
  cValue: { flex: 1.3, paddingVertical: 3, paddingHorizontal: 5, textAlign: 'right', borderRightWidth: 0.5, borderRightColor: '#000' },
  cNote: { flex: 2.4, paddingVertical: 3, paddingHorizontal: 5 },
  // 数値表（等幅列）
  nCell: { flex: 1, paddingVertical: 0.5, paddingHorizontal: 4, textAlign: 'right', borderRightWidth: 0.5, borderRightColor: '#000' },
  nCellLast: { flex: 1, paddingVertical: 0.5, paddingHorizontal: 4, textAlign: 'right' },
  nHead: { flex: 1, paddingVertical: 3, paddingHorizontal: 2, textAlign: 'center', borderRightWidth: 0.5, borderRightColor: '#000' },
  nHeadLast: { flex: 1, paddingVertical: 3, paddingHorizontal: 2, textAlign: 'center' },

  // 計算過程（逐次表示）
  calcBlock: { marginTop: 4, marginBottom: 6, marginLeft: 14 },
  calcLine: { marginBottom: 1 },
  calcIndent: { marginLeft: 40, marginBottom: 1 },

  // 目次
  tocTitle: { fontSize: 12, fontWeight: 'bold', marginBottom: 10 },
  tocRow: { flexDirection: 'row', marginBottom: 3 },
  tocChapter: { flex: 1 },
  tocSection: { flex: 1, marginLeft: 14 },
  tocPage: { width: 40, textAlign: 'right' },
})

interface Props {
  state: AppState
  forest?: ForestDesign | null
  general?: GeneralDesign | null
  hydrologyResult: HydrologyResult | null
  structureResult: StructureCalcResult | null
  dischargeResult: DischargeCalcResult | null
  outlet?: OutletResult | null
  drawings: ProjectDrawings
}

// 本文ページ共通の枠・ページ番号
export function PageChrome({ pageNo }: { pageNo: number }) {
  return (
    <>
      <Text style={styles.pageNo} fixed>- {pageNo} -</Text>
      <View style={styles.frame} fixed />
    </>
  )
}

function KVRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={last ? styles.rowLast : styles.row}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={styles.kvValue}>{value}</Text>
    </View>
  )
}

export function ItemRow({ item, unit, value, note, last }: {
  item: string; unit: string; value: string; note?: string; last?: boolean
}) {
  return (
    <View style={last ? styles.rowLast : styles.row}>
      <Text style={styles.cItem}>{item}</Text>
      <Text style={styles.cUnit}>{unit}</Text>
      <Text style={styles.cValue}>{value}</Text>
      <Text style={styles.cNote}>{note ?? ''}</Text>
    </View>
  )
}

export function ItemHeader() {
  return (
    <View style={styles.row}>
      <Text style={[styles.cItem, styles.hCell]}>項目</Text>
      <Text style={[styles.cUnit, styles.hCell]}>単位</Text>
      <Text style={[styles.cValue, styles.hCell]}>数値</Text>
      <Text style={[styles.cNote, styles.hCell]}>備考</Text>
    </View>
  )
}

const f1 = (n: number) => n.toFixed(1)
const f2 = (n: number) => n.toFixed(2)
const f3 = (n: number) => n.toFixed(3)
const signOf = (n: number) => (n < 0 ? '-' : '+')
const fi = (n: number) => Math.round(n).toLocaleString()

export function PondReportPDF({ state, forest, general, hydrologyResult, structureResult, dischargeResult, outlet, drawings }: Props) {
  const { basic, hydrologyInput, structureInput, dischargeInput } = state
  const standard = prefectureStandards[basic.prefecture]
  const prefectureName = standard?.name ?? basic.prefecture
  const isForest = basic.basis === 'forest'
  const fr = forest?.result
  const gr = general?.result
  const design = fr ?? gr
  const exact = gr?.exact ?? null
  const plan1 = gr?.plan1 ?? null
  const article10 = gr?.article10 ?? null
  const generalStandard = GENERAL_STANDARDS[basic.prefecture]
  const forestStandard = FOREST_STANDARDS[basic.prefecture]
  const region = effectiveRegion(basic)
  const customSource = basic.customRainfall.source.trim() || '出典は未入力'
  const isCustom = region?.customYears.includes(basic.returnPeriodYears) ?? false
  const coeff = region?.coefficients[basic.returnPeriodYears]
  const runoffC = fr?.designRunoff ?? gr?.runoff ?? 0
  const basisTitle = isForest ? '林地開発許可（森林法）' : generalStandard.basisLabel
  const formula = 'r = a / (t^n + b)'
  const intensityAt = (t: number) => (coeff ? calcRainfallIntensity(t, coeff) : 0)
  // 許容放流量に対応する降雨強度
  const rc = runoffC > 0 && basic.basinAreaHa > 0
    ? (360 * basic.allowableDischargeM3s) / (runoffC * basic.basinAreaHa)
    : 0
  // 最大となる継続時間が表・グラフに収まるよう範囲を決める
  const tMax = hydrologyResult && hydrologyResult.criticalDurationMin > 360 ? 1440 : 360
  // 洪水調節容量（堆砂量を除く値）
  const floodStorageM3 = design?.floodStorageM3 ?? 0
  const noControl = hydrologyResult !== null && (fr?.planStorageM3 ?? floodStorageM3) === 0
  // 条件が入力済みなら 2.1 流域条件のページが加わる
  const infiltration = exact?.infiltration ?? null
  const onsite = exact?.onsite ?? null
  const gravel = exact?.gravel ?? null
  // 浸透施設・オンサイト貯留施設・砕石空隙貯留浸透施設を見込む場合は、それぞれの節（1ページ）が 2.1 の後に加わる
  const channels = fr?.channels ?? null              // 下流水路の流下能力（2.2 の1ページが加わる）
  const flood = fr?.flood ?? null                    // 水害の防止（その次の1ページが加わる）
  const floodNo = channels ? '2.3' : '2.2'
  const release = dischargeResult?.release ?? null
  const extra = (design ? 1 : 0) + (channels ? 1 : 0) + (flood ? 1 : 0) + (article10 ? 1 : 0) + (infiltration ? 1 : 0) + (onsite ? 1 : 0) + (gravel ? 1 : 0)
  const basinTitle = fr ? '2.1 流域条件及び許容放流量' : '2.1 流域条件及び設計堆砂量'
  const sec = (n: number) => `2.${n + extra}`
  const chartTitle = `${sec(2)} ${exact ? 'ハイエトグラフ、ハイドログラフ及び水位・貯留量曲線' : 'ハイドログラフ及び貯留量曲線'}`
  // 短い確率年でも判定する場合は、その節（1ページ）がグラフの後に加わる。雨水排水計画その１ではグラフのページがないため1ページ減る
  const periods = plan1 ? -1 : exact && exact.periods.length > 1 ? 1 : 0
  const extraPeriods = exact
    ? exact.periods.slice(1).map((x) => ({ ...x, outflowM3s: x.routing.maxOutflowM3s }))
    : (flood?.conditions.slice(1) ?? []).map((c) => ({
        ...c, outflowM3s: release?.checks.find((x) => x.condition.returnPeriodYears === c.returnPeriodYears)?.outflowM3s,
      }))
  // 計画確率年の洪水調節容量。水害の防止では n 年確率の容量のほうが大きいことがある
  const planStorageM3 = fr?.planStorageM3 ?? (exact ? storageOf(exact.routing) : floodStorageM3)
  const periodsTitle = `${sec(3)} 確率年ごとの放流量`
  const { levels } = drawings
  const topWidthM = structureResult?.topWidthM ?? 0

  // 必要調節容量の計算過程表（20分刻み）
  const storageRows = coeff
    ? Array.from({ length: 18 }, (_, i) => ((i + 1) * tMax) / 18).map((t) => {
        const r = intensityAt(t)
        const q = calcPeakFlow(runoffC, r, basic.basinAreaHa)
        const v = noControl ? 0 : storageAt(t, coeff, rc, runoffC, basic.basinAreaHa)
        return { t, r, q, v }
      })
    : []

  // グラフ描画用の細かい刻み（範囲を72分割）の曲線データ
  const curveRows = coeff
    ? Array.from({ length: 72 }, (_, i) => ((i + 1) * tMax) / 72).map((t) => {
        const r = intensityAt(t)
        const q = calcPeakFlow(runoffC, r, basic.basinAreaHa)
        const v = noControl ? 0 : storageAt(t, coeff, rc, runoffC, basic.basinAreaHa)
        return { t, q, v }
      })
    : []

  const irregular = isIrregular(structureInput)
  const shapeLabel = irregular ? '不整形' : structureInput.shape === 'rectangular' ? '矩形' : '台形'
  const vertical = structureInput.shape === 'rectangular' || (irregular && structureInput.slopeRatio <= 0)
  const slopeText = vertical ? '－' : `1:${structureInput.slopeRatio}`
  const stages = irregular && poolErrors(structureInput).length === 0 ? stageRows(structureInput) : []
  const designAreaM2 = stages.length > 0 ? calcPoolArea(structureInput) : 0
  const pondTitle = irregular ? '6.1 調整池断面図（模式図）' : '6.1 調整池平面図・断面図'
  const dischargeTypeLabel =
    exact ? orificeTypeLabel(exact)
    : plan1 ? `オリフィス（${ORIFICE_SHAPE_LABELS[plan1.orifice.shape]}）`
    : dischargeInput.type === 'orifice' ? 'オリフィス'
    : dischargeInput.type === 'weir' ? '越流堰'
    : 'オリフィス＋越流堰'
  const hasOrifice = !exact && !plan1 && (dischargeInput.type === 'orifice' || dischargeInput.type === 'both')
  const hasWeir = !exact && !plan1 && (dischargeInput.type === 'weir' || dischargeInput.type === 'both')
  // 両方の放流設備や放流管を計算すると 4章が長くなるため、4.2 以降を次のページに分ける
  const split = design && ((hasOrifice && hasWeir) || release || (outlet && !exact) || (outlet && exact && (exact.orifices.length > 1 || periods > 0))) ? 1 : 0
  const appendix = general && exact ? appendixTables(general, exact, 11 + extra + periods + split) : []
  const refOf = (key: string) => appendix.find((t) => t.key === key)?.ref ?? ''
  const spillwaySection = forest
    ? <ForestSpillwaySection forest={forest} freeboardM={structureInput.freeboardM} />
    : general ? <GeneralStructureSection general={general} /> : null
  const structureSection = <>{spillwaySection}{outlet && <OutletSection outlet={outlet} />}</>
  const designDepthOk = dischargeResult?.designDepthOk ?? dischargeResult?.isDischargeOk
  // 両方の放流設備では 4.1 が長いため、次のページの先頭に置く
  const releaseSection = release && (
    <ReleaseSection release={release} waterDepthM={structureInput.waterDepthM} no={hasOrifice && hasWeir ? 4 : 3} />
  )
  const orificeArea = Math.PI * Math.pow(dischargeInput.orificeDiameterM / 2, 2)
  const orificeSillM = (design && depthForVolume(structureInput, design.sedimentM3)) ?? 0
  const orificeDepthM = structureInput.waterDepthM - orificeSillM
  const orificeHeadM = orificeDepthM - dischargeInput.orificeDiameterM / 2
  const fullFlow = orificeDepthM >= 1.8 * dischargeInput.orificeDiameterM
  const weirHead = structureInput.waterDepthM * 0.1

  return (
    <Document>
      {/* ============ 表紙 ============ */}
      <Page size="A4" style={styles.coverPage}>
        <Text style={styles.coverTitle}>調整池・調節池の計算{'\n'}設計計算書</Text>
        <Text style={styles.coverMid}>{basic.projectName || '（案件名未入力）'}</Text>
        <Text style={styles.coverSub}>
          {basisTitle}準拠{'\n'}{prefectureName}基準　{plan1 ? '雨水排水計画その１' : `確率年 1/${basic.returnPeriodYears}年`}
        </Text>
        <Text style={styles.coverDate}>作成日: {new Date().toLocaleDateString('ja-JP')}</Text>
      </Page>

      {/* ============ 目次 ============ */}
      <Page size="A4" style={styles.page}>
        <View style={styles.frame} fixed />
        <Text style={styles.tocTitle}>目次</Text>
        <View style={styles.tocRow}><Text style={styles.tocChapter}>1章 設計条件</Text><Text style={styles.tocPage}>1</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocSection}>1.1 名称及び年確率</Text><Text style={styles.tocPage}>1</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocSection}>1.2 基本条件</Text><Text style={styles.tocPage}>1</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocChapter}>2章 流域</Text><Text style={styles.tocPage}>2</Text></View>
        {design && <View style={styles.tocRow}><Text style={styles.tocSection}>{basinTitle}</Text><Text style={styles.tocPage}>2</Text></View>}
        {channels && <View style={styles.tocRow}><Text style={styles.tocSection}>{CHANNEL_TITLE}</Text><Text style={styles.tocPage}>3</Text></View>}
        {flood && <View style={styles.tocRow}><Text style={styles.tocSection}>{floodTitle(floodNo)}</Text><Text style={styles.tocPage}>{channels ? 4 : 3}</Text></View>}
        {article10 && <View style={styles.tocRow}><Text style={styles.tocSection}>{ARTICLE10_TITLE}</Text><Text style={styles.tocPage}>3</Text></View>}
        {infiltration && <View style={styles.tocRow}><Text style={styles.tocSection}>2.2 浸透施設</Text><Text style={styles.tocPage}>3</Text></View>}
        {exact && onsite && <View style={styles.tocRow}><Text style={styles.tocSection}>2.{onsiteSection(exact)} オンサイト貯留施設</Text><Text style={styles.tocPage}>{onsiteSection(exact) + 1}</Text></View>}
        {exact && gravel && <View style={styles.tocRow}><Text style={styles.tocSection}>2.{gravelSection(exact)} 砕石空隙貯留浸透施設</Text><Text style={styles.tocPage}>{gravelSection(exact) + 1}</Text></View>}
        <View style={styles.tocRow}><Text style={styles.tocSection}>{sec(1)} 必要調節容量</Text><Text style={styles.tocPage}>{2 + extra}</Text></View>
        {!plan1 && <View style={styles.tocRow}><Text style={styles.tocSection}>{chartTitle}</Text><Text style={styles.tocPage}>{3 + extra}</Text></View>}
        {periods > 0 && <View style={styles.tocRow}><Text style={styles.tocSection}>{periodsTitle}</Text><Text style={styles.tocPage}>{4 + extra}</Text></View>}
        <View style={styles.tocRow}><Text style={styles.tocChapter}>3章 貯留施設</Text><Text style={styles.tocPage}>{4 + extra + periods}</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocSection}>3.1 貯留施設の容量</Text><Text style={styles.tocPage}>{4 + extra + periods}</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocSection}>3.2 水位－面積曲線及び水位－容量曲線</Text><Text style={styles.tocPage}>{5 + extra + periods}</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocChapter}>4章 放流施設</Text><Text style={styles.tocPage}>{6 + extra + periods}</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocSection}>4.1 放流量計算</Text><Text style={styles.tocPage}>{6 + extra + periods}</Text></View>
        {design && <View style={styles.tocRow}><Text style={styles.tocSection}>{fr ? '4.2 余水吐及び天端高' : '4.2 余水吐、余裕高及び法面勾配'}</Text><Text style={styles.tocPage}>{6 + extra + periods + split}</Text></View>}
        {outlet && <View style={styles.tocRow}><Text style={styles.tocSection}>4.3 放流管</Text><Text style={styles.tocPage}>{6 + extra + periods + split}</Text></View>}
        <View style={styles.tocRow}><Text style={styles.tocChapter}>5章 総括表</Text><Text style={styles.tocPage}>{7 + extra + periods + split}</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocSection}>5.1 設計値の一覧</Text><Text style={styles.tocPage}>{7 + extra + periods + split}</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocSection}>5.2 計算結果のまとめ</Text><Text style={styles.tocPage}>{8 + extra + periods + split}</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocChapter}>6章 図面</Text><Text style={styles.tocPage}>{9 + extra + periods + split}</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocSection}>{pondTitle}</Text><Text style={styles.tocPage}>{9 + extra + periods + split}</Text></View>
        <View style={styles.tocRow}><Text style={styles.tocSection}>6.2 放流施設構造図</Text><Text style={styles.tocPage}>{10 + extra + periods + split}</Text></View>
        {appendix.map((t) => <View key={t.key} style={styles.tocRow}><Text style={styles.tocChapter}>{t.title}</Text><Text style={styles.tocPage}>{t.page}</Text></View>)}
      </Page>

      {/* ============ 1章 設計条件 ============ */}
      <Page size="A4" style={styles.page}>
        <PageChrome pageNo={1} />
        <Text style={styles.chapterTitle}>1章 設計条件</Text>

        <Text style={styles.sectionTitle}>1.1 名称及び年確率</Text>
        <View style={styles.table}>
          <KVRow label="適用基準" value={`${basisTitle}　${isForest ? forestStandard.title : generalStandard.title}`} />
          <KVRow label="年確率" value={`1/${basic.returnPeriodYears}年${plan1 ? '　（必要調節容量は地域別の値によるため、参考の流出量だけに用いる）' : ''}`} last />
        </View>

        <Text style={styles.sectionTitle}>1.2 基本条件</Text>
        <View style={styles.table}>
          <KVRow label="案件名" value={basic.projectName || '未入力'} />
          <KVRow label="都道府県" value={prefectureName} />
          <KVRow label="流域面積 A (ha)" value={f3(basic.basinAreaHa)} />
          {general && <KVRow label="調整池の形式" value={DAM_TYPE_LABELS[general.input.pondType]} />}
          {general && generalStandard.exactMethod && <KVRow label="洪水調節容量の計算方法" value={exact ? '厳密計算法（後方集中型降雨・貯留追跡計算）' : plan1 ? '雨水排水計画その１（地域別の1ha当たりの容量）' : '簡便式'} />}
          {general && generalStandard.article10 && <KVRow label="洪水調節容量の計算方法" value={article10 ? '技術基準 第10条（2段階の調節・貯留追跡計算）' : '技術基準 第11条（簡便式）'} />}
          <KVRow label="降雨強度式の地域" value={region?.name ?? '－'} />
          {region?.customYears.map((y) => (
            <KVRow key={y} label={`手入力の降雨強度式 1/${y}年`} value={`r = ${formulaText(region.coefficients[y])}　（${customSource}）`} />
          ))}
          <KVRow label="流出係数 f" value={f3(runoffC)} />
          <KVRow label="許容放流量 Qa (m³/s)" value={`${f3(basic.allowableDischargeM3s)}${extraPeriods.map((x) => `　　1/${x.returnPeriodYears} 年確率 ${f3(x.allowableM3s)}`).join('')}`} />
          <KVRow label="洪水到達時間 tc (min)" value={f1(hydrologyInput.concentrationTimeMin)} last />
        </View>
        {region && customRainfallWarnings(region).map((w) => <Text key={w} style={styles.calcLine}>※ 要確認：{w}</Text>)}
      </Page>

      {/* ============ 2章 流域 ============ */}
      {forest && <ForestBasinPage forest={forest} notes={[...(region?.notes ?? []), ...forestStandard.notes]} byArea={forestStandard.rules.downstreamByArea} floodNo={floodNo} pageNo={2} />}
      {channels && <ChannelPage survey={channels} areaHa={basic.basinAreaHa} pageNo={3} />}
      {forest && flood && <ForestFloodPage forest={forest} flood={flood} planYears={basic.returnPeriodYears} no={floodNo} pageNo={channels ? 4 : 3} />}
      {general && (
        <GeneralBasinPage general={general} standard={generalStandard}
          allowableDischargeM3s={basic.allowableDischargeM3s} pageNo={2} />
      )}
      {exact && article10 && <Article10Page plan={article10} exact={exact} pageNo={3} />}
      {general && exact && infiltration && <InfiltrationPage general={general} exact={exact} pageNo={3} />}
      {general && exact && onsite && (
        <OnsitePage general={general} exact={exact} pageNo={onsiteSection(exact) + 1} appendixRef={refOf('onsite')} />
      )}
      {general && exact && gravel && (
        <GravelPage general={general} exact={exact} pageNo={gravelSection(exact) + 1} appendixRef={refOf('gravel')} />
      )}
      <Page size="A4" style={styles.page}>
        <PageChrome pageNo={2 + extra} />
        {!design && <Text style={styles.chapterTitle}>2章 流域</Text>}
        <Text style={styles.sectionTitle}>{sec(1)} 必要調節容量</Text>

        <View style={styles.table}>
          <KVRow label="降雨強度式名称" value={isCustom ? `手入力の式（${customSource}）` : region ? `${region.name}（${standard.rainfall.source}）` : '－'} />
          <KVRow label="確率年（年）" value={String(basic.returnPeriodYears)} />
          <KVRow
            label="計算時使用降雨強度式"
            value={coeff ? `${formula} [ a=${coeff.a.toFixed(3)} b=${coeff.b.toFixed(4)} n=${coeff.n.toFixed(4)} ]` : '－'}
          />
          <KVRow label="流出係数 f" value={f3(runoffC)} />
          <KVRow label="流域面積 A (ha)" value={f3(basic.basinAreaHa)} last />
        </View>

        <Text style={styles.clause}>1) 降雨強度式</Text>
        <View style={styles.calcBlock}>
          <Text style={styles.calcLine}>
            {formula}{coeff ? ` [ a=${coeff.a.toFixed(3)} b=${coeff.b.toFixed(4)} n=${coeff.n.toFixed(4)} ]` : ''}
          </Text>
        </View>

        <Text style={styles.clause}>2) 計画流出量（合理式）</Text>
        <View style={styles.calcBlock}>
          <Text style={styles.calcLine}>Q = 1/360 ・ f ・ r ・ A</Text>
          {hydrologyResult && coeff && (
            <>
              <Text style={styles.calcLine}>
                r(tc) = {`${coeff.a.toFixed(3)} / (${f1(hydrologyInput.concentrationTimeMin)}^${coeff.n.toFixed(4)} ${signOf(coeff.b)} ${Math.abs(coeff.b).toFixed(4)})`}
                {' '}= {f3(intensityAt(hydrologyInput.concentrationTimeMin))} (mm/hr)
              </Text>
              <Text style={styles.calcLine}>
                Q = 1/360 × {f3(runoffC)} × {f3(intensityAt(hydrologyInput.concentrationTimeMin))} × {f3(basic.basinAreaHa)}
              </Text>
              <Text style={styles.calcIndent}>= {f3(hydrologyResult.peakFlowM3s)} (m³/s)</Text>
            </>
          )}
        </View>

        {general && exact ? (
          <ExactStorageBody general={general} exact={exact}
            allowableDischargeM3s={basic.allowableDischargeM3s} rainRef={refOf('rain')} appendixRef={refOf('pond')} periodsNo={sec(3)} />
        ) : general && plan1 ? <Plan1StorageBody general={general} plan1={plan1} /> : (
          <>
            <Text style={styles.clause}>3) 必要調節容量</Text>
            <View style={styles.calcBlock}>
              <Text style={styles.calcLine}>V(t) = ( r - rc / 2 ) × 60 × t × f × A / 360　（簡便式）</Text>
              <Text style={styles.calcLine}>
                Qa = {f3(basic.allowableDischargeM3s)} (m³/s)　　rc = 360 × Qa / ( f × A ) = {f3(rc)} (mm/hr)
              </Text>
            </View>
            {storageRows.length > 0 && (
              <View style={[styles.table, { width: 360 }]}>
                <View style={styles.row}>
                  <Text style={[styles.nHead, styles.hCell]}>継続時間 t{'\n'}(min)</Text>
                  <Text style={[styles.nHead, styles.hCell]}>降雨強度 r{'\n'}(mm/hr)</Text>
                  <Text style={[styles.nHead, styles.hCell]}>流出量 Q{'\n'}(m³/s)</Text>
                  <Text style={[styles.nHeadLast, styles.hCell]}>貯留量 V{'\n'}(m³)</Text>
                </View>
                {storageRows.map(({ t, r, q, v }, i) => (
                  <View key={t} style={i === storageRows.length - 1 ? styles.rowLast : styles.row}>
                    <Text style={styles.nCell}>{t}</Text>
                    <Text style={styles.nCell}>{f2(r)}</Text>
                    <Text style={styles.nCell}>{f3(q)}</Text>
                    <Text style={styles.nCellLast}>{fi(v)}</Text>
                  </View>
                ))}
              </View>
            )}
            {hydrologyResult && (
              <View style={styles.calcBlock}>
                <Text style={styles.calcLine}>
                  {noControl
                    ? '計画流出量が許容放流量以下のため、洪水調節は不要である。'
                    : `最大貯留量となる継続時間 t = ${hydrologyResult.criticalDurationMin} (min)`}
                </Text>
                <Text style={styles.calcLine}>
                  {extraPeriods.length > 0 && !exact
                    ? `∴ 洪水調節容量 Vf = ${fi(floodStorageM3)} (m³)　（1/${basic.returnPeriodYears} 年確率 ${fi(planStorageM3)} (m³) と n 年確率の大きい値。${floodNo} による）`
                    : `∴ 洪水調節容量 Vf = ${fi(floodStorageM3)} (m³)`}
                </Text>
                {design && (
                  <>
                    <Text style={styles.calcLine}>
                      設計堆砂量 Vs = {fr && forest
                        ? `${f3(fr.sedimentAreaHa)} (ha) × ${forest.input.sedimentRate} (m³/ha/年) × ${forest.input.sedimentYears} (年) = `
                        : ''}{fi(design.sedimentM3)} (m³){fr ? '' : '　（2.1 による）'}
                    </Text>
                    <Text style={styles.calcLine}>∴ 必要貯留量 V = Vf + Vs = {fi(design.requiredStorageM3)} (m³)</Text>
                  </>
                )}
              </View>
            )}
          </>
        )}
      </Page>

      {/* ============ 2.2 ハイドログラフ・貯留量曲線 ============ */}
      {!plan1 && <Page size="A4" style={styles.page}>
        <PageChrome pageNo={3 + extra} />
        <Text style={styles.sectionTitle}>{chartTitle}</Text>

        {!exact && <Text style={styles.clause}>1) 流入量曲線（ハイドログラフ）</Text>}
        {general && exact ? (
          <ExactCharts exact={exact} allowableDischargeM3s={basic.allowableDischargeM3s} waterDepthM={structureInput.waterDepthM} />
        ) : curveRows.length > 0 ? (
          <>
            <XYChart
              xMax={tMax}
              xStep={tMax / 6}
              xLabel="継続時間 t (min)"
              yLabel="流量 (m³/s)"
              yFmt={(v) => v.toFixed(2)}
              series={[
                { label: '流入量 Q(t)', points: curveRows.map(({ t, q }) => ({ x: t, y: q })) },
                {
                  label: '許容放流量 Qa',
                  points: [{ x: 0, y: basic.allowableDischargeM3s }, { x: tMax, y: basic.allowableDischargeM3s }],
                  dashed: true,
                },
              ]}
              legendPos="tr"
            />
            <Text style={[styles.calcLine, { marginLeft: 14, marginBottom: 8 }]}>
              流入量 Q(t) のうち許容放流量 Qa を超える分を調節池で調節する。
            </Text>

            <Text style={styles.clause}>2) 必要調節容量曲線</Text>
            <XYChart
              xMax={tMax}
              xStep={tMax / 6}
              xLabel="継続時間 t (min)"
              yLabel="貯留量 (m³)"
              yFmt={(v) => Math.round(v).toLocaleString()}
              series={[
                { label: '貯留量 V(t)', points: curveRows.map(({ t, v }) => ({ x: t, y: v })) },
              ]}
              marker={hydrologyResult && !noControl ? {
                x: hydrologyResult.criticalDurationMin,
                y: planStorageM3,
                label: `Vmax = ${fi(planStorageM3)} m³ (t = ${hydrologyResult.criticalDurationMin} min)`,
              } : undefined}
              legendPos={hydrologyResult && hydrologyResult.criticalDurationMin < tMax * 0.4 ? 'tr' : 'tl'}
            />
            {hydrologyResult && !noControl && (
              <Text style={[styles.calcLine, { marginLeft: 14 }]}>
                貯留量 V(t) は継続時間 t = {hydrologyResult.criticalDurationMin} (min) で最大となり、{`洪水調節容量 ${planStorageM3 === floodStorageM3 ? 'Vf' : `（1/${basic.returnPeriodYears} 年確率）`} = ${fi(planStorageM3)} (m³) を得る。`}
              </Text>
            )}
          </>
        ) : (
          <Text style={styles.clause}>※ 降雨強度式が未設定のためグラフを描画できません。</Text>
        )}
      </Page>}

      {exact && periods > 0 && (
        <PeriodsPage exact={exact} areaHa={basic.basinAreaHa} title={periodsTitle} pageNo={4 + extra} appendix={appendix} />
      )}

      {/* ============ 3章 貯留施設 ============ */}
      <Page size="A4" style={styles.page}>
        <PageChrome pageNo={4 + extra + periods} />
        <Text style={styles.chapterTitle}>3章 貯留施設</Text>
        <Text style={styles.sectionTitle}>3.1 貯留施設の容量</Text>

        <Text style={styles.clause}>1) 貯留施設情報</Text>
        <View style={styles.table}>
          <KVRow label="断面形状" value={shapeLabel} />
          {irregular ? (
            <>
              <KVRow label="池底の標高 (m)" value={stages.length > 0 ? f2(stages[0].elevationM) : '－'} />
              <KVRow label="設計水位の標高 (m)" value={stages.length > 0 ? f2(stages[0].elevationM + structureInput.waterDepthM) : '－'} />
            </>
          ) : (
            <>
              <KVRow label="池底幅 B (m)" value={f2(structureInput.bottomWidthM)} />
              <KVRow label="池長 L (m)" value={f2(structureInput.poolLengthM)} />
            </>
          )}
          <KVRow label="設計水深 h (m)" value={f2(structureInput.waterDepthM)} />
          <KVRow label="法面勾配" value={slopeText} />
          <KVRow label="余裕高 (m)" value={f2(structureInput.freeboardM)} last />
        </View>

        {!irregular && <Text style={styles.clause}>2) 断面図{drawings.pond ? `　　${drawings.pond.cross.scale}` : ''}</Text>}
        {!irregular && drawings.pond && <DrawingPdf drawing={drawings.pond.cross} />}

        {structureResult ? (
          <>
            <Text style={styles.clause}>{irregular ? 2 : 3}) 容量計算</Text>
            {irregular && <StageVolumeTable structure={structureInput} />}
            <View style={styles.calcBlock}>
              {irregular ? (
                <Text style={styles.calcLine}>V' = Σ {'{'} ( A1 + A2 ) / 2 × Δh {'}'} = {fi(structureResult.actualVolumeM3)} (m³)</Text>
              ) : structureInput.shape === 'rectangular' ? (
                <>
                  <Text style={styles.calcLine}>V' = B × h × L</Text>
                  <Text style={styles.calcLine}>
                    = {f2(structureInput.bottomWidthM)} × {f2(structureInput.waterDepthM)} × {f2(structureInput.poolLengthM)}
                  </Text>
                  <Text style={styles.calcLine}>= {fi(structureResult.actualVolumeM3)} (m³)</Text>
                </>
              ) : (
                <>
                  <Text style={styles.calcLine}>
                    設計水位での水面幅 T = B + 2 × n × h = {f2(structureInput.bottomWidthM)} + 2 × {structureInput.slopeRatio} × {f2(structureInput.waterDepthM)} = {f2(topWidthM)} (m)
                  </Text>
                  <Text style={styles.calcLine}>
                    断面積 A = ( B + T ) / 2 × h = ( {f2(structureInput.bottomWidthM)} + {f2(topWidthM)} ) / 2 × {f2(structureInput.waterDepthM)} = {f2(((structureInput.bottomWidthM + topWidthM) / 2) * structureInput.waterDepthM)} (m²)
                  </Text>
                  <Text style={styles.calcLine}>
                    V' = A × L = {f2(((structureInput.bottomWidthM + topWidthM) / 2) * structureInput.waterDepthM)} × {f2(structureInput.poolLengthM)} = {fi(structureResult.actualVolumeM3)} (m³)
                  </Text>
                </>
              )}
              <Text style={styles.calcLine}>
                全深 = h + 余裕高 = {f2(structureInput.waterDepthM)} + {f2(structureInput.freeboardM)} = {f2(structureResult.totalDepthM)} (m)
              </Text>
            </View>

            <Text style={styles.clause}>{irregular ? 3 : 4}) 容量の判定</Text>
            <View style={styles.table}>
              <ItemHeader />
              <ItemRow item="必要貯留量 V（堆砂量を含む）" unit="m³" value={hydrologyResult ? fi(hydrologyResult.requiredStorageM3) : '－'} />
              <ItemRow item="貯留容量 V'" unit="m³" value={fi(structureResult.actualVolumeM3)} />
              <ItemRow
                item="容量の判定"
                unit="－"
                value={structureResult.isCapacityOk ? 'OK' : 'NG'}
                note={hydrologyResult
                  ? `V' = ${fi(structureResult.actualVolumeM3)} ${structureResult.isCapacityOk ? '≥' : '<'} V = ${fi(hydrologyResult.requiredStorageM3)}`
                  : ''}
                last
              />
            </View>
            <View style={styles.calcBlock}>
              <Text style={styles.calcLine}>
                {structureResult.isCapacityOk
                  ? '∴ 貯留容量は必要貯留量を満足する。'
                  : '∴ 貯留容量が不足している。池形状の見直しが必要である。'}
              </Text>
            </View>
          </>
        ) : (
          <Text style={styles.clause}>※ 構造設計未完了</Text>
        )}
      </Page>

      <StageCurvePage structure={structureInput} levels={levels} pageNo={5 + extra + periods} />

      {/* ============ 4章 放流施設 ============ */}
      <Page size="A4" style={styles.page}>
        <PageChrome pageNo={6 + extra + periods} />
        <Text style={styles.chapterTitle}>4章 放流施設</Text>
        <Text style={styles.sectionTitle}>4.1 放流量計算</Text>

        {exact ? (
          <ExactDischargeSection exact={exact} waterDepthM={structureInput.waterDepthM} />
        ) : plan1 ? <Plan1DischargeSection plan1={plan1} waterDepthM={structureInput.waterDepthM} /> : <View style={styles.table}>
          <KVRow label="放流施設形式" value={dischargeTypeLabel} />
          {hasOrifice && <KVRow label="オリフィス孔径 D (m)" value={f3(dischargeInput.orificeDiameterM)} />}
          {hasOrifice && <KVRow label="オリフィス個数" value={`${dischargeInput.orificeCount} 個`} />}
          {hasWeir && <KVRow label="越流長 Lw (m)" value={f2(dischargeInput.weirLengthM)} />}
          <KVRow label="設計水深 h (m)" value={f2(structureInput.waterDepthM)} last />
        </View>}

        {exact || plan1 ? null : dischargeResult ? (
          <>
            {hasOrifice && (
              <>
                <Text style={styles.clause}>1) オリフィス放流量</Text>
                <View style={styles.calcBlock}>
                  <Text style={styles.calcLine}>{fullFlow ? 'Q1 = C ・ A ・ √(2gH) × 個数　（C = 0.6）' : '水深が 1.8D より浅いため、堰の式を円の幅で積分した式による。'}</Text>
                  <Text style={styles.calcLine}>敷高 = 設計堆砂面（池底から） {f3(orificeSillM)} (m)</Text>
                  {fullFlow ? (
                    <>
                      <Text style={styles.calcLine}>
                        A = π/4 × D² = π/4 × {f3(dischargeInput.orificeDiameterM)}² = {orificeArea.toFixed(4)} (m²)
                      </Text>
                      <Text style={styles.calcLine}>
                        H = h - 敷高 - D / 2 = {f3(structureInput.waterDepthM)} - {f3(orificeSillM)} - {f3(dischargeInput.orificeDiameterM)} / 2 = {f3(orificeHeadM)} (m)
                      </Text>
                      <Text style={styles.calcLine}>
                        Q1 = 0.6 × {orificeArea.toFixed(4)} × √(2 × 9.81 × {f3(orificeHeadM)}) × {dischargeInput.orificeCount}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.calcLine}>
                      敷高から設計水位までの水深 = {f3(structureInput.waterDepthM)} - {f3(orificeSillM)} = {f3(orificeDepthM)} (m)
                    </Text>
                  )}
                  <Text style={styles.calcIndent}>{fullFlow ? '' : 'Q1 '}= {f3(dischargeResult.orificeDischargeM3s)} (m³/s)</Text>
                </View>
              </>
            )}
            {hasWeir && (
              <>
                <Text style={styles.clause}>{hasOrifice ? '2)' : '1)'} 越流堰放流量</Text>
                <View style={styles.calcBlock}>
                  <Text style={styles.calcLine}>Q2 = C ・ Lw ・ H^(3/2)　（C = 1.6）</Text>
                  <Text style={styles.calcLine}>堰天端は設計水深の 90 % の高さとする。H = 0.1 × h = {f3(weirHead)} (m)</Text>
                  <Text style={styles.calcLine}>
                    Q2 = 1.6 × {f2(dischargeInput.weirLengthM)} × {f3(weirHead)}^(3/2)
                  </Text>
                  <Text style={styles.calcIndent}>= {f3(dischargeResult.weirDischargeM3s)} (m³/s)</Text>
                </View>
              </>
            )}

            <Text style={styles.clause}>{hasOrifice && hasWeir ? '3)' : '2)'} 放流量の判定</Text>
            <View style={styles.table}>
              <ItemHeader />
              {hasOrifice && <ItemRow item="オリフィス放流量 Q1" unit="m³/s" value={f3(dischargeResult.orificeDischargeM3s)} />}
              {hasWeir && <ItemRow item="越流堰放流量 Q2" unit="m³/s" value={f3(dischargeResult.weirDischargeM3s)} />}
              <ItemRow item="合計放流量 Q" unit="m³/s" value={f3(dischargeResult.totalDischargeM3s)} />
              <ItemRow item="許容放流量 Qa" unit="m³/s" value={f3(basic.allowableDischargeM3s)} />
              <ItemRow
                item="放流量の判定"
                unit="－"
                value={designDepthOk ? 'OK' : 'NG'}
                note={`Q = ${f3(dischargeResult.totalDischargeM3s)} ${designDepthOk ? '≤' : '>'} Qa = ${f3(basic.allowableDischargeM3s)}`}
                last
              />
            </View>
            <View style={styles.calcBlock}>
              <Text style={styles.calcLine}>
                {designDepthOk
                  ? '∴ 放流量は許容放流量以下である。'
                  : '∴ 放流量が許容放流量を超過している。放流施設の見直しが必要である。'}
              </Text>
            </View>
            {release && !(hasOrifice && hasWeir) && releaseSection}
          </>
        ) : (
          <Text style={styles.clause}>※ 放流設備設計未完了</Text>
        )}
        {!split && structureSection}
      </Page>
      {split > 0 && (
        <Page size="A4" style={styles.page}>
          <PageChrome pageNo={7 + extra + periods} />
          {hasOrifice && hasWeir && releaseSection}
          {structureSection}
        </Page>
      )}

      {/* ============ 5章 総括表 ============ */}
      <Page size="A4" style={styles.page}>
        <PageChrome pageNo={7 + extra + periods + split} />
        <Text style={styles.chapterTitle}>5章 総括表</Text>
        <Text style={styles.sectionTitle}>5.1 設計値の一覧　{basic.projectName || '（案件名未入力）'}</Text>

        <View style={styles.table}>
          <ItemHeader />
          <ItemRow item="流出域面積 A" unit="ha" value={f3(basic.basinAreaHa)} />
          <ItemRow item="降雨強度式" unit="－" value="r=a/(t^n+b)" note={coeff ? `a=${coeff.a.toFixed(1)} b=${coeff.b.toFixed(1)} n=${coeff.n.toFixed(4)}` : ''} />
          <ItemRow item="計画降雨超過確率" unit="年" value={String(basic.returnPeriodYears)} />
          <ItemRow item="流出率 f" unit="－" value={f3(runoffC)} note={isForest ? '開発中・開発後の大きい値' : '面積による加重平均'} />
          <ItemRow item="洪水到達時間" unit="min" value={f1(hydrologyInput.concentrationTimeMin)} />
          <ItemRow item="許容放流量 Qa" unit="m³/s" value={f3(basic.allowableDischargeM3s)} note={fr ? `${fr.allowableBasis}による` : article10 ? `1/${basic.returnPeriodYears} 年確率（2.2 による）` : ''} />
          <ItemRow item="計画流出量 Q" unit="m³/s" value={hydrologyResult ? f3(hydrologyResult.peakFlowM3s) : '－'} />
          {infiltration && (
            <ItemRow item="設計浸透量" unit="m³/h" value={f1(infiltration.zones.reduce((s, z) => s + z.design.designM3h, 0))}
              note={`設計浸透強度 ${infiltration.zones.map((z) => f2(z.design.intensityMmhr)).join('・')} mm/hr`} />
          )}
          {onsite && (
            <ItemRow item="オンサイト貯留施設の貯留量" unit="m³" value={onsite.design.storageM3.toLocaleString()}
              note={`水深 ${f3(onsite.design.depthM)} m　放流量 ${f3(onsite.design.routing.maxOutflowM3s)} m³/s`} />
          )}
          {gravel && (
            <ItemRow item="砕石空隙貯留の設計貯留量" unit="m³" value={Math.floor(gravel.design.capacityM3 + 1e-6).toLocaleString()}
              note={`最大貯留量 ${gravel.design.storageM3.toLocaleString()} m³　設計浸透量 ${f1(gravel.design.designM3h)} m³/h`} />
          )}
          {exact && (infiltration || onsite || gravel) && (
            <ItemRow item="調整池への最大流入量" unit="m³/s" value={f3(exact.peakInflowM3s)}
              note={`${[infiltration && '浸透施設', onsite && 'オンサイト貯留', gravel && '砕石空隙貯留'].filter(Boolean).join('・')}の効果を見込む`} />
          )}
          {plan1 ? <ItemRow item="1ha当たりの必要洪水調節容量" unit="m³/ha" value={fi(plan1.area.rate)} note="手引 図4-1" />
            : <ItemRow item={exact ? '最高水位となる時刻' : '臨界継続時間'} unit="min" value={hydrologyResult ? String(hydrologyResult.criticalDurationMin) : '－'} />}
          <ItemRow item="必要貯留量 V（堆砂量を含む）" unit="m³" value={hydrologyResult ? fi(hydrologyResult.requiredStorageM3) : '－'}
            note={exact && planStorageM3 < floodStorageM3 ? `1/${exact.governing.returnPeriodYears} 年確率の容量で決まる（${sec(3)}）` : planStorageM3 < floodStorageM3 ? `n 年確率の容量で決まる（${floodNo}）` : ''} />
          {design && <ItemRow item="　うち設計堆砂量 Vs" unit="m³" value={fi(design.sedimentM3)} />}
          <ItemRow item="断面形状" unit="－" value={shapeLabel} />
          {irregular ? (
            <ItemRow item="池底の標高" unit="m" value={stages.length > 0 ? f2(stages[0].elevationM) : '－'} />
          ) : (
            <>
              <ItemRow item="池底幅 B" unit="m" value={f2(structureInput.bottomWidthM)} />
              <ItemRow item="池長 L" unit="m" value={f2(structureInput.poolLengthM)} />
            </>
          )}
          <ItemRow item="法面勾配" unit="－" value={slopeText} />
          <ItemRow item="設計水深 h" unit="m" value={f2(structureInput.waterDepthM)} />
          <ItemRow item="余裕高" unit="m" value={f2(structureInput.freeboardM)} />
          {fr && (
            <ItemRow item="天端高の判定" unit="－"
              value={structureInput.freeboardM >= fr.requiredFreeboardM - 1e-9 ? 'OK' : 'NG'}
              note={`必要余裕高 ${f2(fr.requiredFreeboardM)} m`} />
          )}
          {general && (
            <>
              <ItemRow item="余裕高の判定" unit="－" value={CHECK_LABELS[general.checks.freeboard.status]} note={general.checks.freeboard.required} />
              <ItemRow item="法面勾配の判定" unit="－" value={CHECK_LABELS[general.checks.slope.status]} note={general.checks.slope.required} />
            </>
          )}
          {design?.spillway && <ItemRow item="余水吐設計流量" unit="m³/s" value={f3(design.spillway.dischargeM3s)} note={`${design.spillway.returnPeriod}年確率 × ${design.spillway.factor}`} />}
          <ItemRow item="全深" unit="m" value={structureResult ? f2(structureResult.totalDepthM) : '－'} />
          {irregular
            ? <ItemRow item="設計水位の水面積" unit="m²" value={stages.length > 0 ? fi(designAreaM2) : '－'} />
            : <ItemRow item="設計水位での水面幅 T" unit="m" value={structureResult ? f2(topWidthM) : '－'} />}
          <ItemRow item="貯留容量 V'" unit="m³" value={structureResult ? fi(structureResult.actualVolumeM3) : '－'} />
          <ItemRow
            item="容量の判定"
            unit="－"
            value={structureResult ? (structureResult.isCapacityOk ? 'OK' : 'NG') : '－'}
            note={structureResult && hydrologyResult
              ? `V' ${structureResult.isCapacityOk ? '≥' : '<'} V`
              : ''}
          />
          <ItemRow item="放流施設形式" unit="－" value={dischargeTypeLabel} />
          {exact?.orifices.length === 0 && <ItemRow item="オリフィス寸法 / 個数" unit="m / 個" value="－" />}
          {exact?.orifices.slice(0, 1).map((o) => (
            <ItemRow key={o.stage} item="オリフィス寸法 / 個数" unit="m / 個" value={`${orificeSize(o)} / ${o.count}`}
              note={exact.orifices.length > 1 ? `最下段（全${exact.orifices.length}段は 4.1）` : ''} />
          ))}
          {plan1 && <ItemRow item="オリフィス寸法 / 個数" unit="m / 個" value={`${orificeSize(plan1.orifice)} / ${plan1.orifice.count}`} />}
          {hasOrifice && <ItemRow item="オリフィス孔径 / 個数" unit="m / 個" value={`${f3(dischargeInput.orificeDiameterM)} / ${dischargeInput.orificeCount}`} />}
          {hasWeir && <ItemRow item="越流長 Lw" unit="m" value={f2(dischargeInput.weirLengthM)} />}
          <ItemRow item={exact ? '最大放流量 Q' : '合計放流量 Q（設計水深のとき）'} unit="m³/s" value={dischargeResult ? f3(dischargeResult.totalDischargeM3s) : '－'} />
          <ItemRow
            item="放流量の判定"
            unit="－"
            value={dischargeResult ? (dischargeResult.isDischargeOk ? 'OK' : 'NG') : '－'}
            note={!dischargeResult ? '' : exact && periods > 0
              ? `確率年ごとに判定（${sec(3)}）`
              : release ? (release.checks.length > 1 ? '確率年ごとに判定（4.1）' : '最高水位を含めて判定（4.1）')
              : `Q ${dischargeResult.isDischargeOk ? '≤' : '>'} Qa`}
            last={!outlet}
          />
          {outlet && <ItemRow item="放流管の内径" unit="mm" value={String(outlet.diameterMm)} note={`${outlet.ok ? 'OK' : 'NG'}　必要な内径 ${f3(outlet.requiredM)} m`} last />}
        </View>
      </Page>
      <SummaryPage
        pageNo={8 + extra + periods + split} title={basic.projectName || '（案件名未入力）'}
        inputs={[
          ['適用基準', basisTitle],
          plan1 ? ['地域 / 方法', `${prefectureName} ${region?.name ?? ''} / その１`] : ['地域 / 確率年', `${prefectureName} ${region?.name ?? ''} / 1/${basic.returnPeriodYears}年`],
          ['降雨強度式', coeff ? `${coeff.a.toFixed(1)} / (t^${coeff.n.toFixed(4)} ${signOf(coeff.b)} ${Math.abs(coeff.b).toFixed(1)})` : '－'],
          ['流域面積 A', `${f3(basic.basinAreaHa)} ha`],
          ['流出率 f', f3(runoffC)],
          ['洪水到達時間', `${f1(hydrologyInput.concentrationTimeMin)} min`],
          ['許容放流量 Qa', `${f3(basic.allowableDischargeM3s)} m³/s`],
          ...extraPeriods.map((x): [string, string] => [`　〃 1/${x.returnPeriodYears}年`, `${f3(x.allowableM3s)} m³/s`]),
          ['池の形状', irregular ? `不整形　設計水位の水面積 ${fi(designAreaM2)} m²` : `${shapeLabel}　B ${f2(structureInput.bottomWidthM)} × L ${f2(structureInput.poolLengthM)} m${structureInput.shape === 'rectangular' ? '' : `　1:${structureInput.slopeRatio}`}`],
          ['設計水深 / 余裕高', `${f2(structureInput.waterDepthM)} m / ${f2(structureInput.freeboardM)} m`],
          ...(exact && exact.orifices.length > 0
            ? orificeRows(exact, '放流施設').map(({ orifice: o, item, sill }): [string, string] =>
                [item, `${sill ? '' : 'オリフィス '}${orificeSize(o)}（${o.count}個）${sill && `　${sill}`}`])
            : [['放流施設', plan1 ? `オリフィス ${orificeSize(plan1.orifice)}（${plan1.orifice.count}個）` : dischargeTypeLabel] as [string, string]]),
        ]}
        results={[
          ['最大流入量', exact ? `${f3(exact.peakInflowM3s)} m³/s` : hydrologyResult ? `${f3(hydrologyResult.peakFlowM3s)} m³/s` : '－'],
          ['最大放流量', dischargeResult ? `${f3(release?.checks[0].outflowM3s ?? dischargeResult.totalDischargeM3s)} m³/s` : '－'],
          ...extraPeriods.map((x): [string, string] => [`　〃 1/${x.returnPeriodYears}年`, x.outflowM3s === undefined ? '－' : `${f3(x.outflowM3s)} m³/s`]),
          ['洪水調節容量 Vf', design ? `${fi(design.floodStorageM3)} m³` : '－'],
          ['設計堆砂量 Vs', design ? `${fi(design.sedimentM3)} m³` : '－'],
          ['必要貯留量 V', hydrologyResult ? `${fi(hydrologyResult.requiredStorageM3)} m³` : '－'],
          ["貯留容量 V'", structureResult ? `${fi(structureResult.actualVolumeM3)} m³` : '－'],
          ['余水吐設計流量', design?.spillway ? `${f3(design.spillway.dischargeM3s)} m³/s` : '－'],
          ...(outlet ? [['放流管の内径', `${outlet.diameterMm} mm`] as [string, string]] : []),
        ]}
        checks={[
          ['貯留容量', structureResult ? (structureResult.isCapacityOk ? 'OK' : 'NG') : '－'],
          ...(exact && exact.orifices.length > 0 ? [['最高水位', exact.governing.highWaterDepthM <= structureInput.waterDepthM + 0.005 ? 'OK' : 'NG'] as [string, string]] : []),
          ...(release ? [['最高水位', release.checks.every((c) => c.levelOk) ? 'OK' : 'NG'] as [string, string]] : []),
          ['放流量', dischargeResult ? (dischargeResult.isDischargeOk ? 'OK' : 'NG') : '－'],
          ...(fr ? [['天端高', structureInput.freeboardM >= fr.requiredFreeboardM - 1e-9 ? 'OK' : 'NG'] as [string, string]] : []),
          ...(general ? [
            ['余裕高', CHECK_LABELS[general.checks.freeboard.status]], ['法面勾配', CHECK_LABELS[general.checks.slope.status]],
          ] as [string, string][] : []),
          ...(outlet ? [['放流管', outlet.ok ? 'OK' : 'NG'] as [string, string]] : []),
        ]}
        structure={structureInput} levels={levels}
        chart={(width) => general && exact
          ? <ExactMiniCharts exact={exact} waterDepthM={structureInput.waterDepthM} width={width} />
          : curveRows.length > 0 && !plan1 ? (
            <XYChart width={width} height={250} xMax={tMax} xStep={tMax / 3} xLabel="継続時間 t (min)" yLabel="必要調節容量 V (m³)" yFmt={(v) => Math.round(v).toLocaleString()}
              series={[{ label: 'V(t)', points: curveRows.map(({ t, v }) => ({ x: t, y: v })) }]} legendPos="tl" />
          ) : null}
      />
      <DrawingPages title={pondTitle} pond={drawings.pond} works={drawings.works} pageNo={9 + extra + periods + split} />
      <AppendixPages tables={appendix} />
    </Document>
  )
}
