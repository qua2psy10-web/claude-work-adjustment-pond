import { Page, Text, View } from '@react-pdf/renderer'
import { COVERS, COVER_LABELS, DAM_TYPE_LABELS, PERMEABILITY_LABELS } from '../standards/forest'
import type { ForestDesign, ForestPhase } from '../calc/forest'
import { ItemHeader, ItemRow, PageChrome, styles } from './PondReportPDF'

const f3 = (n: number) => n.toFixed(3)
const f2 = (n: number) => n.toFixed(2)
const PHASES: ForestPhase[] = ['before', 'during', 'after']

// 2.1 流出係数・許容放流量
export function ForestBasinPage({ forest, notes, pageNo }: { forest: ForestDesign; notes: string[]; pageNo: number }) {
  const { input, result: r } = forest
  const head = ['地表状態', '開発前 A\n(ha)', '開発前 f', '開発中 A\n(ha)', '開発中 f', '開発後 A\n(ha)', '開発後 f']
  const rows = COVERS.filter((k) => PHASES.some((p) => input.areas[p][k] > 0)).map((k) => [
    COVER_LABELS[k],
    ...PHASES.flatMap((p) => input.areas[p][k] > 0 ? [f3(input.areas[p][k]), f2(input.coefficients[p][k])] : ['－', '－']),
  ])
  rows.push(['合計／平均', ...PHASES.flatMap((p) => [f3(r.basinAreaHa), f3(r.runoff[p])])])

  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.chapterTitle}>2章 流域</Text>
      <Text style={styles.sectionTitle}>2.1 流域条件及び許容放流量</Text>

      <Text style={styles.clause}>1) 流出係数　{PERMEABILITY_LABELS[input.permeability]}</Text>
      <View style={styles.table}>
        <View style={styles.row}>
          {head.map((h, i) => (
            <Text key={h} style={[i === 6 ? styles.nHeadLast : styles.nHead, styles.hCell, i === 0 ? { flex: 2.6 } : {}]}>{h}</Text>
          ))}
        </View>
        {rows.map((cells, n) => (
          <View key={cells[0]} style={n === rows.length - 1 ? styles.rowLast : styles.row}>
            {cells.map((v, i) => (
              <Text key={i} style={[i === 6 ? styles.nCellLast : styles.nCell, i === 0 ? { flex: 2.6, textAlign: 'left' } : {}]}>{v}</Text>
            ))}
          </View>
        ))}
      </View>
      <View style={styles.calcBlock}>
        <Text style={styles.calcLine}>平均流出係数 f = Σ( Ai × fi ) / ΣAi</Text>
        <Text style={styles.calcLine}>
          設計流出係数 f = max( 開発中 {f3(r.runoff.during)} , 開発後 {f3(r.runoff.after)} ) = {f3(r.designRunoff)}
        </Text>
      </View>

      <Text style={styles.clause}>2) 開発前ピーク流量</Text>
      <View style={styles.calcBlock}>
        <Text style={styles.calcLine}>単位時間 t = {r.concentrationTimeMin} (min)　（流域面積 {f3(r.basinAreaHa)} ha）</Text>
        <Text style={styles.calcLine}>Q0 = 1/360 ・ f0 ・ r ・ A</Text>
        <Text style={styles.calcLine}>= 1/360 × {f3(r.runoff.before)} × {f3(r.intensityMmhr)} × {f3(r.basinAreaHa)} = {f3(r.peakBeforeM3s)} (m³/s)</Text>
      </View>

      <Text style={styles.clause}>3) 許容放流量</Text>
      <View style={styles.calcBlock}>
        {r.downstreamAllowableM3s !== null && (
          <>
            <Text style={styles.calcLine}>下流地点の流下能力による放流量　q = Qj × ( a × f0 ) / ( Aj × F0j )</Text>
            <Text style={styles.calcLine}>
              = {f3(input.downstreamCapacityM3s)} × ( {f3(r.basinAreaHa)} × {f3(r.runoff.before)} ) / ( {f3(input.downstreamAreaHa)} × {f3(input.downstreamRunoffC)} ) = {f3(r.downstreamAllowableM3s)} (m³/s)
            </Text>
          </>
        )}
        {input.agreedDischargeM3s > 0 && (
          <Text style={styles.calcLine}>河川等管理者との協議値 = {f3(input.agreedDischargeM3s)} (m³/s)</Text>
        )}
        <Text style={styles.calcLine}>∴ 許容放流量 Qa = {f3(r.allowableDischargeM3s)} (m³/s)　（{r.allowableBasis}による）</Text>
      </View>

      <Text style={styles.clause}>4) 留意事項</Text>
      <View style={styles.calcBlock}>
        {[...r.warnings, ...notes].map((w) => <Text key={w} style={styles.calcLine}>・{w}</Text>)}
      </View>
    </Page>
  )
}

// 4.2 余水吐・天端高
export function ForestSpillwaySection({ forest, freeboardM }: { forest: ForestDesign; freeboardM: number }) {
  const { input, result: r } = forest
  const ok = freeboardM >= r.requiredFreeboardM - 1e-9
  return (
    <View wrap={false}>
      <Text style={styles.sectionTitle}>4.2 余水吐及び天端高　{DAM_TYPE_LABELS[input.damType]}</Text>
      <View style={styles.calcBlock}>
        {r.spillway ? (
          <>
            <Text style={styles.calcLine}>
              設計流量 Qs = {r.spillway.factor} × 1/360 × {f3(r.designRunoff)} × {f3(r.spillway.intensityMmhr)} × {f3(r.basinAreaHa)} = {f3(r.spillway.dischargeM3s)} (m³/s)　（200年確率）
            </Text>
            <Text style={styles.calcLine}>
              越流水深 Hs = ( Qs / ( 1.6 × {f2(input.spillwayWidthM)} ) )^(2/3) = {f3(r.spillway.headM)} (m)
            </Text>
            <Text style={styles.calcLine}>必要余裕高 = Hs + 0.6 = {f3(r.requiredFreeboardM)} (m)</Text>
          </>
        ) : (
          <Text style={styles.calcLine}>掘込式のため余水吐は計上しない（溢水しても破堤のおそれがない場合）。必要余裕高 = {f2(r.requiredFreeboardM)} (m)</Text>
        )}
      </View>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="天端高の判定" unit="－" value={ok ? 'OK' : 'NG'}
          note={`余裕高 ${f2(freeboardM)} ${ok ? '≥' : '<'} 必要 ${f2(r.requiredFreeboardM)}`} last />
      </View>
    </View>
  )
}
