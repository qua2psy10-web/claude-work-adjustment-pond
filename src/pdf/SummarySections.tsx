import { Page, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'
import { calcPoolArea, calcPoolVolume } from '../calc/structure'
import { isIrregular, poolErrors, stageRows, volumeSteps } from '../calc/stages'
import type { StructureInput } from '../types'
import { PageChrome, styles } from './PondReportPDF'
import type { StageLevel } from '../drawings/levels'
import { StageChart } from './charts'

const f2 = (n: number) => n.toFixed(2)
const f1 = (n: number) => n.toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

// 3.1 不整形な池の容量計算表（平均断面法）
export function StageVolumeTable({ structure }: { structure: StructureInput }) {
  const head = ['標高\n(m)', '池底から\n(m)', '水面積 A\n(m²)', '平均面積\n(m²)', '高さ Δh\n(m)', '区間容量\n(m³)', '累計容量\n(m³)']
  const steps = volumeSteps(stageRows(structure), structure.waterDepthM)
  const last = head.length - 1
  const compact = steps.length > 12 ? { fontSize: 8, lineHeight: 1.35 } : {}      // 3.1 を1ページに収める
  return (
    <>
      <Text style={[styles.calcLine, { marginLeft: 14 }]}>標高ごとの水面積から、平均断面法により求める。標高の間の水面積は直線で補間する。最下行は設計水位である。</Text>
      <View style={styles.table}>
        <View style={styles.row}>
          {head.map((t, i) => <Text key={t} style={[i < last ? styles.nHead : styles.nHeadLast, styles.hCell]}>{t}</Text>)}
        </View>
        {steps.map((r, k) => {
          const cells = [f2(r.elevationM), f2(r.depthM), f1(r.areaM2), ...[r.meanAreaM2, r.heightM, r.stepM3].map((v, i) => (v === null ? '－' : i === 1 ? f2(v) : f1(v))), f1(r.volumeM3)]
          return (
            <View key={k} style={k === steps.length - 1 ? styles.rowLast : styles.row}>
              {cells.map((v, i) => <Text key={i} style={[i < last ? styles.nCell : styles.nCellLast, compact]}>{v}</Text>)}
            </View>
          )
        })}
      </View>
    </>
  )
}

// 3.2 水位－面積曲線及び水位－容量曲線
export function StageCurvePage({ structure, levels, pageNo }: { structure: StructureInput; levels: StageLevel[]; pageNo: number }) {
  const topM = structure.waterDepthM + structure.freeboardM
  const areaAt = (waterDepthM: number) => calcPoolArea({ ...structure, waterDepthM })
  const volumeAt = (waterDepthM: number) => calcPoolVolume({ ...structure, waterDepthM })
  const over = levels.some((l) => l.depthM > topM + 1e-9)
  const errors = poolErrors(structure)
  const top = isIrregular(structure) ? stageRows(structure).at(-1) : undefined
  const extended = top && Math.max(topM, ...levels.map((l) => l.depthM)) > top.depthM + 1e-6
  if (errors.length > 0) {
    return (
      <Page size="A4" style={styles.page}>
        <PageChrome pageNo={pageNo} />
        <Text style={styles.sectionTitle}>3.2 水位－面積曲線及び水位－容量曲線</Text>
        <Text style={styles.clause}>※ 池の寸法の入力が足りないため、曲線を描けません。</Text>
      </Page>
    )
  }
  const head = ['水位', '池底からの高さ (m)', '水面積 (m²)', '容量 (m³)']
  const rows = [...levels].sort((a, b) => a.depthM - b.depthM)
    .map((l) => [l.label.split(' ')[0], f2(l.depthM), f1(areaAt(l.depthM)), f1(volumeAt(l.depthM))])
  const table = [['池底', f2(0), f1(areaAt(0)), f1(0)], ...rows]
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>3.2 水位－面積曲線及び水位－容量曲線</Text>
      <Text style={styles.clause}>1) 水位－面積曲線（H－A 曲線）</Text>
      <StageChart height={235} topM={topM} valueAt={areaAt} breaks={isIrregular(structure) ? stageRows(structure).map((r) => r.depthM) : []} xLabel="水面積 A (m²)" levels={levels} />
      <Text style={styles.clause}>2) 水位－容量曲線（H－V 曲線）</Text>
      <StageChart height={235} topM={topM} valueAt={volumeAt} xLabel="容量 V (m³)　堆砂量を含む" levels={levels} />
      <Text style={styles.clause}>3) 主な水位の水面積及び容量</Text>
      <View style={styles.table}>
        <View style={styles.row}>
          {head.map((t, i) => <Text key={t} style={[i < 3 ? styles.nHead : styles.nHeadLast, { fontWeight: 'bold' }]}>{t}</Text>)}
        </View>
        {table.map((r, k) => (
          <View key={r[0]} style={k === table.length - 1 ? styles.rowLast : styles.row}>
            {r.map((v, i) => <Text key={i} style={[i < 3 ? styles.nCell : styles.nCellLast, i === 0 ? { textAlign: 'left' } : {}]}>{v}</Text>)}
          </View>
        ))}
      </View>
      {over && <Text style={[styles.calcLine, { marginLeft: 14 }]}>※ 破線は、池の形状を天端より上に延長した計算上の値である。池の寸法の見直しが必要である。</Text>}
      {extended && <Text style={[styles.calcLine, { marginLeft: 14 }]}>※ 標高 {f2(top.elevationM)} m より上は水面積の入力がないため、同じ面積のまま鉛直に延ばした値である。</Text>}
    </Page>
  )
}

type Pair = [string, string]

function PairTable({ title, rows }: { title: string; rows: Pair[] }) {
  return (
    <>
      <Text style={[styles.clause, { fontWeight: 'bold' }]}>{title}</Text>
      <View style={styles.table}>
        {rows.map(([label, value], i) => (
          <View key={label} style={i === rows.length - 1 ? styles.rowLast : styles.row}>
            <Text style={[styles.kvLabel, { width: 84, paddingVertical: 2 }]}>{label}</Text>
            <Text style={[styles.kvValue, { paddingVertical: 2, textAlign: 'right' }]}>{value}</Text>
          </View>
        ))}
      </View>
    </>
  )
}

const COLUMN = 240

// 5.2 計算結果のまとめ（条件・結果・判定・グラフを1枚に示す）
export function SummaryPage({ pageNo, title, inputs, results, checks, structure, levels, chart }: {
  pageNo: number; title: string; inputs: Pair[]; results: Pair[]; checks: Pair[]
  structure: StructureInput; levels: StageLevel[]; chart: (width: number) => ReactNode
}) {
  const topM = structure.waterDepthM + structure.freeboardM
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>5.2 計算結果のまとめ　{title}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ width: COLUMN }}><PairTable title="設計条件" rows={inputs} /></View>
        <View style={{ width: COLUMN }}><PairTable title="計算結果" rows={results} /></View>
      </View>
      <Text style={[styles.clause, { fontWeight: 'bold' }]}>判定</Text>
      <View style={[styles.table, { flexDirection: 'row' }]}>
        {checks.map(([label, value], i) => (
          <View key={label} style={{ flex: 1, borderRightWidth: i < checks.length - 1 ? 0.5 : 0, borderRightColor: '#000' }}>
            <Text style={{ textAlign: 'center', paddingVertical: 2, borderBottomWidth: 0.5, borderBottomColor: '#000' }}>{label}</Text>
            <Text style={{ textAlign: 'center', paddingVertical: 2, fontWeight: 'bold' }}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
        <View style={{ width: COLUMN }}>{chart(COLUMN)}</View>
        <View style={{ width: COLUMN }}>
          <StageChart width={COLUMN} height={276} labelWidth={104} topM={topM} valueAt={(waterDepthM) => calcPoolVolume({ ...structure, waterDepthM })} xLabel="容量 V (m³)　堆砂量を含む" levels={levels} />
        </View>
      </View>
    </Page>
  )
}
