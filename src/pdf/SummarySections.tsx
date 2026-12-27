import { Page, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'
import type { ExactResult } from '../calc/general'
import { calcPoolArea, calcPoolVolume, depthForVolume } from '../calc/structure'
import type { StructureInput } from '../types'
import { PageChrome, styles } from './PondReportPDF'
import { StageChart, type StageLevel } from './charts'

const f2 = (n: number) => n.toFixed(2)
const f1 = (n: number) => n.toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

// 曲線に示す主な水位（池底から）
export function stageLevels({ structure, design, exact }: {
  structure: StructureInput
  design: { sedimentM3: number; requiredStorageM3: number } | null | undefined
  exact: ExactResult | null
}): StageLevel[] {
  const bed = design ? depthForVolume(structure, design.sedimentM3) : null
  // 厳密計算法では追跡計算の最高水位、簡便式では必要貯留量が収まる水位
  const high = exact ? (exact.orifices.length > 0 ? exact.highWaterDepthM : null) : design ? depthForVolume(structure, design.requiredStorageM3) : null
  return [
    { name: '天端', depthM: structure.waterDepthM + structure.freeboardM },
    { name: '設計水位', depthM: structure.waterDepthM },
    { name: exact ? '最高水位' : '必要貯留量の水位', depthM: high },
    ...(exact?.orifices ?? []).filter((o) => o.stage > 1).map((o) => ({ name: `${o.stage}段目敷高`, depthM: o.sillM })),
    { name: '設計堆砂面', depthM: bed },
  ].flatMap(({ name, depthM }) => (depthM !== null && depthM > 0 ? [{ depthM, label: `${name} ${f2(depthM)} m` }] : []))
}

// 3.2 水位－面積曲線及び水位－容量曲線
export function StageCurvePage({ structure, levels, pageNo }: { structure: StructureInput; levels: StageLevel[]; pageNo: number }) {
  const topM = structure.waterDepthM + structure.freeboardM
  const areaAt = (waterDepthM: number) => calcPoolArea({ ...structure, waterDepthM })
  const volumeAt = (waterDepthM: number) => calcPoolVolume({ ...structure, waterDepthM })
  const over = levels.some((l) => l.depthM > topM + 1e-9)
  const head = ['水位', '池底からの高さ (m)', '水面積 (m²)', '容量 (m³)']
  const rows = [...levels].sort((a, b) => a.depthM - b.depthM)
    .map((l) => [l.label.split(' ')[0], f2(l.depthM), f1(areaAt(l.depthM)), f1(volumeAt(l.depthM))])
  const table = [['池底', f2(0), f1(areaAt(0)), f1(0)], ...rows]
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>3.2 水位－面積曲線及び水位－容量曲線</Text>
      <Text style={styles.clause}>1) 水位－面積曲線（H－A 曲線）</Text>
      <StageChart height={235} topM={topM} valueAt={areaAt} xLabel="水面積 A (m²)" levels={levels} />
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
