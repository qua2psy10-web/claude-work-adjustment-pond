import { Page, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'
import { COVERS, COVER_LABELS, DAM_TYPE_LABELS, FLOOD_STATUS_LABELS, PERMEABILITY_LABELS } from '../standards/forest'
import type { ForestDesign, ForestPhase } from '../calc/forest'
import { CHANNEL_SHAPE_LABELS, type ChannelSurvey } from '../calc/channel'
import { isSelected, type FloodResult } from '../calc/forestFlood'
import type { ReleaseCheck } from '../calc/releaseCheck'
import { Grid } from './ExactSections'
import { ItemHeader, ItemRow, PageChrome, styles } from './PondReportPDF'

const f3 = (n: number) => n.toFixed(3)
const f2 = (n: number) => n.toFixed(2)
const f1 = (n: number) => n.toFixed(1)
const PHASES: ForestPhase[] = ['before', 'during', 'after']

// 2.1 流出係数・許容放流量
export function ForestBasinPage({ forest, notes, byArea, floodNo, pageNo }: { forest: ForestDesign; notes: string[]; byArea: boolean; floodNo: string; pageNo: number }) {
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
            <Text style={styles.calcLine}>下流地点の流下能力による放流量　{byArea ? "Qpc = Qc × A / A'" : 'q = Qj × ( a × f0 ) / ( Aj × F0j )'}</Text>
            <Text style={styles.calcLine}>
              = {f3(input.downstreamCapacityM3s)} × {byArea ? `${f3(r.basinAreaHa)} / ${f3(input.downstreamAreaHa)}` : `( ${f3(r.basinAreaHa)} × ${f3(r.runoff.before)} ) / ( ${f3(input.downstreamAreaHa)} × ${f3(input.downstreamRunoffC)} )`} = {f3(r.downstreamAllowableM3s)} (m³/s)
            </Text>
          </>
        )}
        {r.channels && (
          <>
            <Text style={styles.calcLine}>下流の比流量による放流量　Qpc = 最小比流量 × A / 100　（比流量は 2.2 による）</Text>
            <Text style={styles.calcLine}>= {f3(r.channels.specific)} × {f3(r.basinAreaHa)} / 100 = {f3((r.channels.specific * r.basinAreaHa) / 100)} (m³/s)</Text>
          </>
        )}
        {input.agreedDischargeM3s > 0 && (
          <Text style={styles.calcLine}>河川等管理者との協議値 = {f3(input.agreedDischargeM3s)} (m³/s)</Text>
        )}
        {r.flood?.points.some(isSelected) && (
          <Text style={styles.calcLine}>水害の防止による放流量 = {f3(Math.min(...r.flood.points.filter(isSelected).map((p) => p.planAllowableM3s)))} (m³/s)　（{floodNo} による）</Text>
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

const L = ({ children }: { children: ReactNode }) => <Text style={styles.calcLine}>{children}</Text>

// 2.2 下流水路の流下能力及び比流量（栃木県）
export const CHANNEL_TITLE = '2.2 下流水路の流下能力及び比流量'
export function ChannelPage({ survey, areaHa, pageNo }: { survey: ChannelSurvey; areaHa: number; pageNo: number }) {
  const { points, governing, riverSpecific, specific } = survey
  const f4 = (n: number) => n.toFixed(4)
  const sizeOf = ({ input: c }: (typeof points)[number]) =>
    c.shape === 'pipe' ? `φ${f2(c.widthM)}` : c.shape === 'other' ? '－' : `${f2(c.widthM)} × ${f2(c.heightM)}${c.slopeRatio > 0 ? `\n側壁 1:${c.slopeRatio}` : ''}`
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>{CHANNEL_TITLE}</Text>
      <Text style={styles.clause}>1) 計算式</Text>
      <View style={styles.calcBlock}>
        <L>流下能力 Qc = A ・ V　　流速 V = 1/n ・ R^(2/3) ・ I^(1/2)　（マニング式）　　径深 R = A / P</L>
        <L>比流量 q = Qc / A'　　A'：地点の集水区域面積 (km²)</L>
      </View>
      {points.length > 0 && (
        <>
          <Text style={styles.clause}>2) 調査地点の断面</Text>
          <Grid heads={['地点', '断面の形', '寸法 幅×高さ\n(m)', '算定水深\n(m)', '勾配 I', '粗度係数 n', "集水区域面積 A'\n(ha)"]} weights={[1.5, 1.5, 1.5, 1.2, 0.9, 0.9, 1.3]}
            rows={points.map((p) => [
              p.name, p.input.shape === 'other' ? 'その他' : CHANNEL_SHAPE_LABELS[p.input.shape], sizeOf(p),
              p.depthM === null ? '－' : `${f3(p.depthM)}\n（${p.input.depthPercent}%）`, `1/${p.input.slopeInv}`, String(p.input.roughness), f3(p.input.basinHa),
            ])} />
          <Text style={styles.clause}>3) 流下能力計算表</Text>
          <Grid heads={['地点', '断面積 A\n(m²)', '潤辺 P\n(m)', '径深 R\n(m)', '流速 V\n(m/s)', '流下能力 Qc\n(m³/s)', '比流量 q\n(m³/s/km²)', '判定']} weights={[1.5, 1, 1, 1, 1, 1.2, 1.2, 0.8]}
            rows={points.map((p) => [
              p.name, f4(p.areaM2), f3(p.perimeterM), f4(p.radiusM), f3(p.velocityMs), f3(p.capacityM3s), f3(p.specific), p === governing ? '最小' : '',
            ])} />
        </>
      )}
      <Text style={styles.clause}>{points.length > 0 ? 4 : 2}) 許容放流量の算定に用いる比流量</Text>
      <View style={styles.calcBlock}>
        {riverSpecific > 0 && <L>流末の放流河川の比流量 = {f3(riverSpecific)} (m³/s/km²)</L>}
        <L>∴ 比流量 = {f3(specific)} (m³/s/km²)　（{governing?.name ?? '放流河川'}）</L>
        <L>比流量による放流量 Qpc = {f3(specific)} × {f3(areaHa)} / 100 = {f3((specific * areaHa) / 100)} (m³/s)</L>
      </View>
    </Page>
  )
}

// 2.2（流下能力計算表があれば 2.3） 水害の防止（計画確率年及び n 年確率）
export function ForestFloodPage({ forest, flood, planYears, no, pageNo }: { forest: ForestDesign; flood: FloodResult; no: string; planYears: number; pageNo: number }) {
  const { result: r } = forest
  const { points, conditions } = flood
  const selected = points.filter(isSelected)
  const extra = conditions.slice(1)
  const governing = conditions.reduce((m, c) => (c.storageM3 > m.storageM3 ? c : m))
  const below = points.some((p) => p.belowTable && isSelected(p))
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>{floodTitle(no)}</Text>

      <Text style={styles.clause}>1) 下流の地点の選定</Text>
      <View style={styles.calcBlock}>
        <L>開発中及び開発後の 1/{planYears} 年確率のピーク流量を安全に流下させることができず、かつ、ピーク流量の</L>
        <L>増加率が 1% 以上となる地点を対象とする。対象のうち、調節池からの放流量が最小となる地点と、それより流下</L>
        <L>能力が著しく小さい地点を選定する。ピーク流量は合理式による。</L>
        <L>増加率 = a × ( f - f0 ) / ( A × F0 )　　a = {f3(r.basinAreaHa)} (ha)　f0 = {f3(r.runoff.before)}　f = {f3(r.designRunoff)}</L>
      </View>
      <Grid heads={['地点', '集水面積 A\n(ha)', '流出係数\nF0', '到達時間\n(min)', '流下能力\n(m³/s)', '開発前 Q0\n(m³/s)', "開発後 Q'\n(m³/s)", '増加率\n(%)']}
        weights={[1.8, 1, 0.9, 0.9, 0.9, 1, 1, 0.8]}
        rows={points.map((p) => [
          p.name, f3(p.input.areaHa), f3(p.input.runoffC), p.input.concentrationTimeMin.toFixed(0), p.input.capacityM3s > 0 ? f3(p.input.capacityM3s) : '－',
          f3(p.peakBeforeM3s), f3(p.peakAfterM3s), (p.increase * 100).toFixed(1),
        ])} />
      <View style={styles.calcBlock}>
        {points.map((p, i) => <L key={i}>{p.name}：{FLOOD_STATUS_LABELS[p.status]}</L>)}
      </View>

      <Text style={styles.clause}>2) 地点ごとの調節池からの放流量</Text>
      {selected.length > 0 ? (
        <>
          <View style={styles.calcBlock}>
            <L>q = Q0 × ( a × f0 ) / ( A × F0 )</L>
            <L>n 年確率は、地点の開発前ピーク流量が流下能力以下となる最も長い確率年{selected.some((p) => p.input.returnPeriodYears > 0) ? '、又は指定した確率年' : ''}とする。</L>
          </View>
          <Grid heads={['地点', '確率年', '降雨強度 r\n(mm/hr)', 'ピーク流量 Q0\n(m³/s)', '放流量 q\n(m³/s)']} weights={[1.8, 0.9, 1.1, 1.2, 1.1]}
            rows={selected.flatMap((p) => {
              const intensity = (q: number) => f1((360 * q) / (p.input.runoffC * p.input.areaHa))
              return [
                [p.name, `1/${planYears} 年`, intensity(p.peakBeforeM3s), f3(p.peakBeforeM3s), f3(p.planAllowableM3s)],
                ...(p.returnPeriodYears < planYears
                  ? [[p.name, `1/${p.returnPeriodYears} 年`, p.belowTable ? '－' : intensity(p.periodPeakM3s), `${f3(p.periodPeakM3s)}${p.belowTable ? ' ※' : ''}`, f3(p.periodAllowableM3s)]] : []),
              ]
            })} />
          {below && (
            <View style={styles.calcBlock}>
              <L>※ 流下能力が、降雨強度式のある最短の確率年のピーク流量に満たないため、流下能力の値を用いる（安全側）。</L>
            </View>
          )}
        </>
      ) : <View style={styles.calcBlock}><L>対象となる地点がないため、水害の防止による許容放流量は設定しない。</L></View>}

      {extra.length > 0 && (
        <>
          <Text style={styles.clause}>3) 確率年ごとの許容放流量及び必要調節容量</Text>
          <Grid heads={['確率年', '降雨強度式\nr = a / (t^n + b)', '流入量 Q\n(m³/s)', '許容放流量 Qa\n(m³/s)', 'rc\n(mm/hr)', '継続時間 t\n(min)', '調節容量 V\n(m³)']}
            weights={[0.8, 2.3, 0.9, 1.2, 0.9, 1, 1.1]}
            rows={conditions.map((c) => [
              `1/${c.returnPeriodYears} 年`, `a=${c.coeff.a} b=${c.coeff.b} n=${c.coeff.n.toFixed(4)}`, f3(c.peakM3s), f3(c.allowableM3s),
              f2(c.rcMmhr), String(c.durationMin), c.storageM3.toLocaleString(),
            ])} />
          <View style={styles.calcBlock}>
            <L>許容放流量の根拠：{conditions.map((c) => `1/${c.returnPeriodYears} 年 ${c.basis}`).join('、')}</L>
            <L>V は簡便式 V(t) = ( r - rc / 2 ) × 60 × t × f × a / 360 の最大値である。</L>
            <L>∴ 洪水調節容量は、最も大きい 1/{governing.returnPeriodYears} 年確率の {governing.storageM3.toLocaleString()} (m³) とする。</L>
            <L>放流施設が確率年ごとの許容放流量を満たすことは 4.1 で確認する。</L>
          </View>
        </>
      )}
    </Page>
  )
}
export const floodTitle = (no: string) => `${no} 水害の防止のための許容放流量`

// 4.1 簡便式による最高水位と放流量の判定（林地開発・防災調整池で共通）
export function ReleaseSection({ release, waterDepthM, no }: { release: ReleaseCheck; waterDepthM: number; no: number }) {
  const { checks } = release
  const ng = checks.filter((c) => !c.dischargeOk || !c.levelOk)
  const multi = checks.length > 1
  return (
    <View wrap={false}>
      <Text style={styles.clause}>{no}) {multi ? '確率年ごとの判定（水害の防止）' : '最高水位の判定'}</Text>
      <View style={styles.calcBlock}>
        <L>池の貯留量（堆砂量を除く）が、その水位の放流量で必要となる簡便式の調節容量とつり合う水位を最高水位とする。放流量は 4.1 と同じ敷高で求める。</L>
      </View>
      <Grid heads={['確率年', '最高水位\n池底から (m)', '調節容量\n(m³)', '放流量 Q\n(m³/s)', '許容放流量 Qa\n(m³/s)', '判定']} weights={[0.8, 1.1, 1, 1, 1.2, 0.7]}
        rows={checks.map((c) => [
          `1/${c.condition.returnPeriodYears} 年`, f2(c.levelM), c.storageM3.toLocaleString(), f3(c.outflowM3s), f3(c.condition.allowableM3s), c.dischargeOk && c.levelOk ? 'OK' : 'NG',
        ])} />
      <View style={styles.calcBlock}>
        {ng.length === 0 && <L>∴ {multi ? 'すべての確率年で、' : ''}最高水位のときの放流量は許容放流量以下、最高水位は設計水深 {f2(waterDepthM)} (m) 以下である。</L>}
        {checks.some((c) => !c.dischargeOk) && (
          <L>∴ {checks.filter((c) => !c.dischargeOk).map((c) => `1/${c.condition.returnPeriodYears} 年`).join('、')}確率の放流量が許容放流量を超過している。放流施設の見直しが必要である。</L>
        )}
        {checks.some((c) => !c.levelOk) && (
          <L>∴ {checks.filter((c) => !c.levelOk).map((c) => `1/${c.condition.returnPeriodYears} 年`).join('、')}確率の最高水位が設計水深 {f2(waterDepthM)} (m) を超過している。放流施設又は池形状の見直しが必要である。</L>
        )}
      </View>
    </View>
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
              設計流量 Qs = {r.spillway.factor} × 1/360 × {f3(r.designRunoff)} × {f3(r.spillway.intensityMmhr)} × {f3(r.basinAreaHa)} = {f3(r.spillway.dischargeM3s)} (m³/s)　（{r.spillway.returnPeriod}年確率）
            </Text>
            <Text style={styles.calcLine}>
              越流水深 Hs = ( Qs / ( 1.6 × {f2(input.spillwayWidthM)} ) )^(2/3) = {f3(r.spillway.headM)} (m)
            </Text>
            <Text style={styles.calcLine}>必要余裕高 = Hs + 0.6 = {f3(r.requiredFreeboardM)} (m)</Text>
          </>
        ) : (
          <Text style={styles.calcLine}>{r.excavatedNote}必要余裕高 = {f2(r.requiredFreeboardM)} (m)</Text>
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
