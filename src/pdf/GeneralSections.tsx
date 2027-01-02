import { Page, Text, View } from '@react-pdf/renderer'
import { DAM_TYPE_LABELS } from '../standards/forest'
import type { GeneralStandard } from '../standards/general'
import { CHECK_LABELS, type GeneralDesign } from '../calc/general'
import { ItemHeader, ItemRow, PageChrome, styles } from './PondReportPDF'

const f3 = (n: number) => n.toFixed(3)
const f2 = (n: number) => n.toFixed(2)

// 2.1 流域条件（流出係数・堆砂量）
export function GeneralBasinPage({ general, standard, allowableDischargeM3s, pageNo }: {
  general: GeneralDesign; standard: GeneralStandard; allowableDischargeM3s: number; pageNo: number
}) {
  const { input, result: r } = general
  const areas = standard.surfaces.map((s) => input.areas[s.key] ?? 0)
  const s = r.sediment
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.chapterTitle}>2章 流域</Text>
      <Text style={styles.sectionTitle}>2.1 流域条件及び設計堆砂量</Text>

      <Text style={styles.clause}>1) 流出係数</Text>
      <View style={styles.table}>
        <View style={styles.row}>
          <Text style={[styles.cItem, styles.hCell]}>区分</Text>
          <Text style={[styles.cValue, styles.hCell]}>面積 (ha)</Text>
          <Text style={[styles.cValue, styles.hCell]}>流出係数 f</Text>
          <Text style={[styles.cNote, styles.hCell]}>備考</Text>
        </View>
        {standard.surfaces.map((c, i) => (
          <View key={c.key} style={styles.row}>
            <Text style={styles.cItem}>{c.label}</Text>
            <Text style={styles.cValue}>{f3(areas[i])}</Text>
            <Text style={styles.cValue}>{f2(c.runoff)}</Text>
            <Text style={styles.cNote}>{c.note}</Text>
          </View>
        ))}
        <View style={styles.rowLast}>
          <Text style={styles.cItem}>合計／加重平均</Text>
          <Text style={styles.cValue}>{f3(r.basinAreaHa)}</Text>
          <Text style={styles.cValue}>{f3(r.runoffRaw)}</Text>
          <Text style={styles.cNote} />
        </View>
      </View>
      <View style={styles.calcBlock}>
        <Text style={styles.calcLine}>
          f = Σ( Ai × fi ) / ΣAi = ( {standard.surfaces.map((c, i) => `${f3(areas[i])} × ${f2(c.runoff)}`).join(' + ')} ) / {f3(r.basinAreaHa)} = {f3(r.runoffRaw)}
        </Text>
        {r.runoff < r.runoffRaw && <Text style={styles.calcLine}>手引により上限を適用し、f = {f3(r.runoff)} とする。</Text>}
      </View>

      <Text style={styles.clause}>2) 許容放流量</Text>
      <View style={styles.calcBlock}>
        <Text style={styles.calcLine}>
          Qa = {r.plan1 ? `${r.plan1.dischargeRate} × ${f3(r.basinAreaHa)} = ` : ''}{f3(allowableDischargeM3s)} (m³/s)　　比流量 q = Qa / A = {f3(allowableDischargeM3s / r.basinAreaHa)} (m³/s/ha)
        </Text>
        {r.article10 && <Text style={styles.calcLine}>1/{r.article10.planYears} 年確率の値である。確率年ごとの許容放流量は 2.2 に示す。</Text>}
      </View>

      <Text style={styles.clause}>3) 設計堆砂量</Text>
      <View style={styles.calcBlock}>
        <Text style={styles.calcLine}>{s.label}</Text>
        <Text style={styles.calcLine}>
          Vs = {f3(r.sedimentAreaHa)} (ha) × {s.rate} ({s.perYear ? 'm³/ha/年' : 'm³/ha'}){s.perYear ? ` × ${r.sedimentYears} (年)` : ''} = {r.sedimentM3.toLocaleString()} (m³)
        </Text>
      </View>

      <Text style={styles.clause}>4) 準拠基準及び留意事項</Text>
      <View style={styles.calcBlock}>
        {[standard.title, ...r.warnings, ...standard.notes].map((w) => <Text key={w} style={styles.calcLine}>・{w}</Text>)}
      </View>
    </Page>
  )
}

// 4.2 余水吐・余裕高・法面勾配
export function GeneralStructureSection({ general }: { general: GeneralDesign }) {
  const { input, result: r, checks } = general
  return (
    <View wrap={false}>
      <Text style={styles.sectionTitle}>4.2 余水吐、余裕高及び法面勾配　{DAM_TYPE_LABELS[input.pondType]}</Text>
      <View style={styles.calcBlock}>
        {r.spillway ? (
          <>
            {r.spillwayCases.map((c) => (
              <Text key={c.source} style={styles.calcLine}>
                {c.source}: 1/{c.returnPeriod} 年確率 × {c.factor}　Qs = {f3(c.dischargeM3s)} (m³/s)　Hs = {f3(c.headM)} (m)
              </Text>
            ))}
            {r.spillwayCases.length > 0 && <Text style={styles.calcLine}>県の資料により規模が異なるため、大きいほうで設計する。</Text>}
            <Text style={styles.calcLine}>
              設計流量 Qs = {r.spillway.factor} × 1/360 × {f3(r.runoff)} × {f3(r.spillway.intensityMmhr)} × {f3(r.basinAreaHa)} = {f3(r.spillway.dischargeM3s)} (m³/s)　（{r.spillway.returnPeriod}年確率）
            </Text>
            <Text style={styles.calcLine}>
              越流水深 Hs = ( Qs / ( {r.spillway.coeff} × {f2(input.spillwayWidthM)} ) )^(2/3) = {f3(r.spillway.headM)} (m)　　{r.requiredFreeboardM > r.spillway.headM + 1e-9 && `Hs + 0.6 = ${f3(r.requiredFreeboardM)} (m)`}
            </Text>
          </>
        ) : (
          <Text style={styles.calcLine}>掘込式のため余水吐は計上しない（溢水しても破堤のおそれがない場合）。</Text>
        )}
      </View>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item={`余裕高　${checks.freeboard.required}`} unit="－" value={CHECK_LABELS[checks.freeboard.status]} note={checks.freeboard.note} />
        <ItemRow item={`法面勾配　${checks.slope.required}`} unit="－" value={CHECK_LABELS[checks.slope.status]} note={checks.slope.note} last />
      </View>
    </View>
  )
}
