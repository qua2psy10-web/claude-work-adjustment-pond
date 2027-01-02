import { Page, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'
import { storageOf, type ExactResult, type GeneralDesign, type PeriodResult } from '../calc/general'
import { rainfallSteps, type RoutingRow } from '../calc/routing'
import { calcPeakFlow } from '../calc/hydrology'
import { ORIFICE_SHAPE_LABELS, orificeSize, stageDischarge, type PondOrifice } from '../calc/orifice'
import { ItemHeader, ItemRow, PageChrome, styles } from './PondReportPDF'
import { TimePanels, XYChart, type TimePanel } from './charts'
import { niceScale } from './chartLayout'
import { GRAVEL_CLOGGING_DIVISOR, GRAVEL_POROSITY, GRAVEL_SAFETY } from '../calc/gravel'
import { MiddleYears } from './Article10Section'
import { CLOGGING_FACTOR, FACILITY_TYPES } from '../calc/infiltration'

const f1 = (n: number) => n.toFixed(1)
const f2 = (n: number) => n.toFixed(2)
const f3 = (n: number) => n.toFixed(3)
const fi = (n: number) => Math.round(n).toLocaleString()

// 放流施設の形式（形状と段数）
export const orificeTypeLabel = ({ orifices }: ExactResult) => {
  if (orifices.length === 0) return '－'
  return `オリフィス（${orifices.length > 1 ? `${orifices.length}段` : ORIFICE_SHAPE_LABELS[orifices[0].shape]}）`
}
// 複数段のときは、段ごとに1行とする
export const orificeRows = (exact: ExactResult, single: string) =>
  exact.orifices.map((o) => ({
    orifice: o,
    item: exact.orifices.length > 1 ? `オリフィス${o.stage}段目` : single,
    sill: exact.orifices.length > 1 ? `敷高 ${f2(o.sillM)} m` : '',
  }))

const Lines = ({ children }: { children: ReactNode }) => <View style={styles.calcBlock}>{children}</View>
const L = ({ children }: { children: ReactNode }) => <Text style={styles.calcLine}>{children}</Text>

// 浸透施設・オンサイト貯留施設・砕石空隙貯留浸透施設の節番号。2.1 の後に、見込んだ施設の節が順に入る（ページ番号も節の順）
export const infiltrationSection = 2
export const onsiteSection = (exact: ExactResult) => (exact.infiltration ? 3 : 2)
export const gravelSection = (exact: ExactResult) => onsiteSection(exact) + (exact.onsite ? 1 : 0)

// 必要調節容量（貯留追跡計算）の計算条件と結果
export function ExactStorageBody({ general, exact, allowableDischargeM3s, rainRef, appendixRef, periodsNo }: {
  general: GeneralDesign; exact: ExactResult; allowableDischargeM3s: number; rainRef: string; appendixRef: string; periodsNo: string
}) {
  const { result: r } = general
  const { routing, rain, concentrationTimeMin: tc, governing } = exact
  const byPlan = governing === exact.periods[0]
  const total = rain.reduce((s, x) => s + (x * tc) / 60, 0)
  const via = [
    ...(exact.onsite ? [{ name: 'オンサイト貯留施設', section: onsiteSection(exact) }] : []),
    ...(exact.gravel ? [{ name: '砕石空隙貯留浸透施設', section: gravelSection(exact) }] : []),
  ]
  return (
    <>
      <Text style={styles.clause}>3) 計画降雨（後方集中型）</Text>
      <Lines>
        <L>降雨継続時間を {exact.durationHours} 時間とし、洪水到達時間 tc = {f1(tc)} (min) ごとの降雨強度を小さい順に並べ、最後に最大値を置く。</L>
        <L>rk = k × r(k ・ tc) - ( k - 1 ) × r(( k - 1 ) ・ tc)　（k = 1 ～ {rain.length}）</L>
        <L>最大降雨強度 = {f2(rain[rain.length - 1])} (mm/hr)　　総雨量 = {f1(total)} (mm)　　計算過程は{rainRef}に示す。</L>
      </Lines>

      <Text style={styles.clause}>4) 流入ハイドログラフ（合理式連続モデル）</Text>
      <Lines>
        <L>各降雨による流出を、底辺 2tc、頂点 Q = 1/360 ・ f ・ rk ・ A の三角形とし、これを重ね合わせる。</L>
        {exact.infiltration && <L>浸透処理区域と無処理区域に分け、浸透施設の効果を見込む（2.{infiltrationSection} による）。</L>}
        {via.length > 0 && <L>{via.map((v) => v.name).join('・')}を経由する区域は、その流出量を流入量とする（{via.map((v) => `2.${v.section}`).join('・')} による）。</L>}
        <L>最大流入量 = {f3(exact.peakInflowM3s)} (m³/s)</L>
      </Lines>

      <Text style={styles.clause}>5) 貯留追跡計算（厳密計算法）</Text>
      <Lines>
        <L>dV / dt = Qi - Qo　（流入量と放流量の差を、中央差分により 1 分以下の間隔で計算する）</L>
        <L>V(H) は 3.1 の池形状から求める。設計堆砂量 Vs = {fi(r.sedimentM3)} (m³) が池底にたまるものとし、</L>
        <L>その上面（池底から {f2(exact.sedimentDepthM)} m）を{exact.orifices.length > 1 ? '最下段の' : ''}オリフィスの敷高とする。</L>
        <L>放流量 Qo(H) は 4.1 による。計算過程は{appendixRef}に示す。</L>
      </Lines>
      {exact.orifices.length === 0 && <Lines><L>最大流入量が許容放流量以下のため、洪水調節は不要である。</L></Lines>}

      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="最大流入量" unit="m³/s" value={f3(exact.peakInflowM3s)} />
        <ItemRow item="最大放流量" unit="m³/s" value={f3(routing.maxOutflowM3s)} note={`許容放流量 ${f3(allowableDischargeM3s)}`} />
        {exact.orifices.length === 0 && <ItemRow item="オリフィス寸法 b × d" unit="m" value="－" />}
        {exact.orifices.slice(0, 1).map((o) => (
          <ItemRow key={o.stage} item={o.shape === 'circle' ? 'オリフィス内径 D' : 'オリフィス寸法 b × d'} unit="m" value={orificeSize(o)}
            note={exact.orifices.length > 1 ? `最下段の${exact.autoSized ? '自動設定' : '入力値'}（全${exact.orifices.length}段は 4.1）`
              : exact.autoSized ? (exact.periods.length > 1 ? '全確率年で許容放流量以下' : '許容放流量以下となる最大寸法') : '入力値'} />
        ))}
        <ItemRow item="最高水深（敷高から）" unit="m" value={f3(routing.maxDepthM)} />
        <ItemRow item="最高水位となる時刻" unit="min" value={fi(routing.maxTimeMin)} />
        <ItemRow item={byPlan ? '洪水調節容量 Vf' : '最大貯留量'} unit="m³" value={storageOf(routing).toLocaleString()} note={byPlan ? '貯留量の最大値' : `計画確率年（${periodName(exact.periods[0])}）`} last />
      </View>
      <Lines>
        {!byPlan && <L>{periodName(governing)}確率の貯留量がこれより大きいため、洪水調節容量 Vf = {r.floodStorageM3.toLocaleString()} (m³) とする（{periodsNo} による）。</L>}
        <L>設計堆砂量 Vs = {r.sedimentM3.toLocaleString()} (m³)　（2.1 による）</L>
        <L>∴ 必要貯留量 V = Vf + Vs = {r.requiredStorageM3.toLocaleString()} (m³)</L>
      </Lines>
    </>
  )
}

// 2.2 浸透施設（設計浸透量・設計浸透強度・流出抑制効果）
export function InfiltrationPage({ general, exact, pageNo }: { general: GeneralDesign; exact: ExactResult; pageNo: number }) {
  if (!exact.infiltration) return null
  const { zones, floodStorageWithoutM3: without, floodStorageWithM3: withInf } = exact.infiltration
  const { result: r } = general
  const d = zones[0].design
  const byZone = exact.onsite !== null      // オンサイト貯留施設と併用し、流入先の区域ごとに計算した場合
  const others = [exact.onsite && 'オンサイト貯留施設', exact.gravel && '砕石空隙貯留浸透施設'].filter(Boolean).join('・')
  const totalM3h = zones.reduce((s, z) => s + z.design.designM3h, 0)
  const zoneName = (onsite: boolean) => (onsite ? 'オンサイト' : '調整池')
  const facilities = zones.flatMap((z) => z.design.facilities.map((f) => ({ ...f, onsite: z.onsite })))
  const total = exact.rain.reduce((s, x) => s + (x * exact.concentrationTimeMin) / 60, 0)
  const runoffDepth = (qs: number[]) => qs.reduce((s, q) => s + q, 0) * exact.concentrationTimeMin * 60 / (r.basinAreaHa * 10)
  const heads = ['施設', '幅 W\n(m)', '水頭 H\n(m)', '比浸透量\n(m²)', '係数 C', '単位設計浸透量\n(m³/h)', '数量', '浸透量\n(m³/h)']
  const nameFlex = exact.onsite ? 2.4 : 1.7
  const flex = (i: number) => ({ flex: i === 0 ? nameFlex : i === 5 ? 1.4 : 1, fontSize: 8 })
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>2.2 浸透施設</Text>

      <Text style={styles.clause}>1) 単位設計浸透量及び設計浸透量</Text>
      <Lines>
        <L>単位設計浸透量 = C × k0 × 比浸透量　　C = K1 × K2 × α</L>
        <L>飽和透水係数 k0 = {d.permeabilityMh > 0 ? d.permeabilityMh : '－'} (m/h)　　目詰まり K1 = {CLOGGING_FACTOR}　　地下水位 K2 = {f1(d.groundwaterFactor)}　　α: 安全率</L>
      </Lines>
      <View style={styles.table}>
        <View style={styles.row}>
          {heads.map((t, i) => <Text key={t} style={[i < 7 ? styles.nHead : styles.nHeadLast, flex(i), { fontWeight: 'bold' }]}>{t}</Text>)}
        </View>
        {facilities.map(({ facility: f, specificM2, factor, unitM3h, totalM3h: facilityM3h, onsite }, k) => {
          const other = f.type === 'other'
          const cells = [
            `${other ? 'その他' : f.type === 'pit' && byZone ? '浸透ます' : FACILITY_TYPES[f.type].label}${byZone ? `［${onsite ? 'ｵﾝｻｲﾄ' : '調整池'}］` : ''}`,
            f.type === 'pit' || f.type === 'trench' ? f2(f.widthM) : '－',
            other ? '－' : f2(f.headM), other ? '－' : f3(specificM2), other ? '－' : f3(factor),
            unitM3h.toFixed(4), `${f.quantity.toLocaleString()} ${FACILITY_TYPES[f.type].unit}`, f2(facilityM3h),
          ]
          return (
            <View key={k} style={styles.row}>
              {cells.map((c, i) => <Text key={i} style={[i < 7 ? styles.nCell : styles.nCellLast, flex(i), { paddingVertical: 2 }, i === 0 ? { textAlign: 'left' } : {}]}>{c}</Text>)}
            </View>
          )
        })}
        <View style={styles.rowLast}>
          <Text style={[styles.nCell, { flex: nameFlex + 6.4, fontSize: 8, paddingVertical: 2 }]}>設計浸透量 計</Text>
          <Text style={[styles.nCellLast, { fontSize: 8, paddingVertical: 2 }]}>{f2(totalM3h)}</Text>
        </View>
      </View>

      <Text style={styles.clause}>2) 流域の区分</Text>
      {byZone ? (
        <>
          <Grid heads={['流入先', 'A1 (ha)', 'f1', 'A2 (ha)', 'f2', '設計浸透量\n(m³/h)', '設計浸透強度 Ir\n(mm/hr)']}
            rows={zones.map(({ onsite, design: z }) => [
              zoneName(onsite), f3(z.treatedHa), f3(z.treatedRunoff), f3(z.untreatedHa), z.untreatedHa > 0 ? f3(z.untreatedRunoff) : '－', f2(z.designM3h), f2(z.intensityMmhr),
            ])} />
          <Lines>
            <L>A1、f1: 浸透処理区域の面積と流出率　　A2、f2: 無処理区域の面積と流出率</L>
            <L>設計浸透強度 Ir = 設計浸透量 / ( A1 × 10 )</L>
            {r.runoff < r.runoffRaw && <L>流出率は、合成流出係数の上限（{f1(r.runoff)}）に合わせて {f3(r.runoff / r.runoffRaw)} 倍に補正した値である。</L>}
          </Lines>
        </>
      ) : (<>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="浸透処理区域　面積 A1" unit="ha" value={f3(d.treatedHa)} note={`浸透処理面積率 ${f1((d.treatedHa / r.basinAreaHa) * 100)} %`} />
        <ItemRow item="浸透処理区域　流出率 f1" unit="－" value={f3(d.treatedRunoff)} />
        <ItemRow item="無処理区域　面積 A2" unit="ha" value={f3(d.untreatedHa)} note={exact.gravel ? '砕石空隙貯留の集水面積を除く' : ''} />
        <ItemRow item="無処理区域　流出率 f2" unit="－" value={d.untreatedHa > 0 ? f3(d.untreatedRunoff) : '－'} last />
      </View>
      <Lines>
        <L>設計浸透強度 Ir = 設計浸透量 / ( A1 × 10 ) = {f2(d.designM3h)} / ( {f3(d.treatedHa)} × 10 ) = {f2(d.intensityMmhr)} (mm/hr)</L>
        {r.runoff < r.runoffRaw && <L>流出率は、合成流出係数の上限（{f1(r.runoff)}）に合わせて両区域とも {f3(r.runoff / r.runoffRaw)} 倍に補正した値である。</L>}
      </Lines>
      </>)}

      <Text style={styles.clause}>3) 流出量（有効降雨モデル）</Text>
      <Lines>
        <L>浸透処理区域　Q1 = 1/360 ・ ( f1 ・ r - Ir ) ・ A1　（f1 ・ r ≤ Ir のとき Q1 = 0）</L>
        <L>無処理区域　　Q2 = 1/360 ・ f2 ・ r ・ A2</L>
        {byZone
          ? <L>流入先の区域ごとの流出量 = Q1 + Q2　（オンサイト貯留施設の放流量は 2.{onsiteSection(exact)} による）</L>
          : exact.gravel
            ? <L>調整池へ直接流入する量 = Q1 + Q2　（砕石空隙貯留浸透施設の流出量は 2.{gravelSection(exact)} による）</L>
            : <L>調整池への流入量　Qi = Q1 + Q2</L>}
        <L>浸透施設の空隙にたまる量は見込まない。余水吐の設計流量にも浸透施設の効果は見込まない。</L>
      </Lines>

      <Text style={styles.clause}>4) 流出抑制効果{others ? `（${others}を見込む前）` : ''}</Text>
      <EffectTable name="浸透施設" rows={[
        ['最大流入量', 'm³/s', f3(r.peakFlowM3s), f3(Math.max(...exact.flows))],
        ['総雨量に対する流出率', '－', f3(r.runoff), f3(runoffDepth(exact.flows) / total)],
        ['洪水調節容量', 'm³', without.toLocaleString(), withInf.toLocaleString()],
      ]} />
    </Page>
  )
}

export function Grid({ heads, rows, weights }: { heads: string[]; rows: string[][]; weights?: number[] }) {
  const last = heads.length - 1
  const width = (i: number) => (weights ? { flex: weights[i], paddingHorizontal: 4 } : {})
  return (
    <View style={styles.table}>
      <View style={styles.row}>
        {heads.map((t, i) => <Text key={t} style={[i < last ? styles.nHead : styles.nHeadLast, { fontSize: 8, fontWeight: 'bold' }, width(i)]}>{t}</Text>)}
      </View>
      {rows.map((cells, k) => (
        <View key={k} style={k === rows.length - 1 ? styles.rowLast : styles.row}>
          {cells.map((c, i) => <Text key={i} style={[i < last ? styles.nCell : styles.nCellLast, { fontSize: 8, paddingVertical: 2 }, i === 0 ? { textAlign: 'left' } : {}, width(i)]}>{c}</Text>)}
        </View>
      ))}
    </View>
  )
}

// 行が多い表。maxRows を超えるときは、1ページに収まるよう左右2列に分ける
export function SplitGrid({ maxRows, rows, ...rest }: { maxRows: number; heads: string[]; rows: string[][]; weights?: number[] }) {
  if (rows.length <= maxRows) return <Grid rows={rows} {...rest} />
  const half = Math.ceil(rows.length / 2)
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      {[rows.slice(0, half), rows.slice(half)].map((part, i) => <View key={i} style={{ flex: 1 }}><Grid rows={part} {...rest} /></View>)}
    </View>
  )
}

// 施設の有無による比較。rows: 項目・単位・なし・あり
function EffectTable({ name, rows }: { name: string; rows: string[][] }) {
  return (
    <View style={styles.table}>
      <View style={styles.row}>
        <Text style={[styles.cItem, styles.hCell]}>項目</Text>
        <Text style={[styles.cUnit, styles.hCell]}>単位</Text>
        <Text style={[styles.cValue, styles.hCell]}>{name}なし</Text>
        <Text style={[styles.cValue, styles.hCell, { borderRightWidth: 0 }]}>{name}あり</Text>
      </View>
      {rows.map(([item, unit, a, b], i) => (
        <View key={item} style={i === rows.length - 1 ? styles.rowLast : styles.row}>
          <Text style={styles.cItem}>{item}</Text>
          <Text style={styles.cUnit}>{unit}</Text>
          <Text style={styles.cValue}>{a}</Text>
          <Text style={[styles.cValue, { borderRightWidth: 0 }]}>{b}</Text>
        </View>
      ))}
    </View>
  )
}

// オンサイト貯留施設（施設の条件・貯留追跡計算の結果・調整池への効果）
export function OnsitePage({ general, exact, pageNo, appendixRef }: {
  general: GeneralDesign; exact: ExactResult; pageNo: number; appendixRef: string
}) {
  if (!exact.onsite) return null
  const { design: o, peakInflowWithoutM3s, floodStorageWithoutM3: without } = exact.onsite
  const { result: r } = general
  const inf = exact.infiltration?.zones.find((z) => z.onsite)?.design
  const xMax = 2880
  const pts = o.routing.rows.filter((x) => x.t <= xMax)
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>2.{onsiteSection(exact)} オンサイト貯留施設</Text>

      <Text style={styles.clause}>1) 施設の条件</Text>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="集水面積 A" unit="ha" value={f3(o.areaHa)} note={`流域面積の ${f1((o.areaHa / r.basinAreaHa) * 100)} %`} />
        <ItemRow item="流出率 f" unit="－" value={f3(o.runoff)}
          note={inf ? `浸透施設を併用（Ir = ${f2(inf.intensityMmhr)} mm/hr）` : ''} />
        <ItemRow item="貯留面積 S" unit="m²" value={fi(o.storageAreaM2)} />
        <ItemRow item="最大貯留水深（地盤面から）" unit="m" value={f2(o.maxDepthM)} note={`貯留可能容量 ${Math.floor(o.capacityM3 + 1e-6).toLocaleString()} m³`} />
        <ItemRow item="側溝の深さ hg" unit="m" value={f2(o.gutterDepthM)} note="側溝の底をオリフィス敷高とする" />
        <ItemRow item="施設の許容放流量" unit="m³/s" value={f3(o.allowableM3s)} note={o.allowableAuto ? '調整池と同じ比流量' : '入力値'} last />
      </View>

      <Text style={styles.clause}>2) 貯留追跡計算（厳密計算法）</Text>
      <Lines>
        <L>dV / dt = Qi - Qo　　V(H) = S ・ ( H - hg )　（H: 側溝の底からの水深。H ≤ hg のとき V = 0）</L>
        <L>Qo(H) は調整池のオリフィスと同じ式による（C = {f2(o.orifice.coeff)}）。側溝にたまる量は見込まない。</L>
        <L>満水後は、あふれた分を放流量に加えて調整池に流入させる。計算過程は{appendixRef}に示す。</L>
      </Lines>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="最大流入量" unit="m³/s" value={f3(o.peakInflowM3s)} />
        <ItemRow item="オリフィス寸法 b × d" unit="m" value={`${f3(o.orifice.widthM)} × ${f3(o.orifice.heightM)}`} note={o.autoSized ? '自動設定' : '入力値'} />
        <ItemRow item="オリフィスからの最大放流量" unit="m³/s" value={f3(o.routing.maxOutflowM3s)} />
        <ItemRow item="満水後の最大越流量" unit="m³/s" value={o.routing.maxOverflowM3s > 0 ? f3(o.routing.maxOverflowM3s) : '－'} note={o.routing.maxOverflowM3s > 0 ? '' : '越流なし'} />
        <ItemRow item="最大貯留量" unit="m³" value={o.storageM3.toLocaleString()} />
        <ItemRow item="最大水深（地盤面から）" unit="m" value={f3(o.depthM)} />
        <ItemRow item="降雨終了後の排水時間" unit="hr" value={o.drainMin === null ? '－' : f1(o.drainMin / 60)} note={o.drainMin === null ? '計算期間内に終わらない' : ''} last />
      </View>
      <XYChart
        height={165} xMax={xMax} xStep={360} xLabel="時刻 t (min)" yLabel="流量 (m³/s)" yFmt={(v) => v.toFixed(2)}
        series={[
          { label: '流入量', points: pts.map((x) => ({ x: x.t, y: x.inflowM3s })) },
          { label: '放流量', points: pts.map((x) => ({ x: x.t, y: x.outflowM3s })), dashed: true },
        ]}
        legendPos="tr"
      />

      <Text style={styles.clause}>3) 調整池への効果</Text>
      <EffectTable name="オンサイト" rows={[
        ['調整池への最大流入量', 'm³/s', f3(peakInflowWithoutM3s), f3(exact.peakInflowM3s)],
        ['洪水調節容量', 'm³', without.toLocaleString(), r.floodStorageM3.toLocaleString()],
      ]} />
      <Lines>
        <L>参考: 手引 第11条(1) の差し引きによる値 = {without.toLocaleString()} - {o.storageM3.toLocaleString()} = {Math.max(0, without - o.storageM3).toLocaleString()} (m³)</L>
      </Lines>
    </Page>
  )
}

// 砕石空隙貯留浸透施設（単位設計浸透量・設計貯留量・貯留追跡計算・調整池への効果）
export function GravelPage({ general, exact, pageNo, appendixRef }: {
  general: GeneralDesign; exact: ExactResult; pageNo: number; appendixRef: string
}) {
  if (!exact.gravel) return null
  const { design: g, peakInflowWithoutM3s, floodStorageWithoutM3: without } = exact.gravel
  const { input } = g
  const { result: r } = general
  const xMax = 2880
  const pts = g.routing.rows.filter((x) => x.t <= xMax)
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>2.{gravelSection(exact)} 砕石空隙貯留浸透施設</Text>

      <Text style={styles.clause}>1) 施設の条件</Text>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="集水面積 A" unit="ha" value={f3(g.areaHa)} note={`流域面積の ${f1((g.areaHa / r.basinAreaHa) * 100)} %`} />
        <ItemRow item="流出率 f" unit="－" value={f3(g.runoff)} />
        <ItemRow item="設置面積 S" unit="m²" value={fi(input.planAreaM2)} />
        <ItemRow item="砕石層の厚さ hs" unit="m" value={f2(input.thicknessM)} note="3～4号単粒度砕石" />
        <ItemRow item="設計水頭 H" unit="m" value={f2(g.headM)} note={`砕石層 ${f2(input.thicknessM)} + 敷砂 ${f2(input.sandM)}`} />
        <ItemRow item="飽和透水係数 k0" unit="m/h" value={String(input.permeabilityMh)} last />
      </View>

      <Text style={styles.clause}>2) 設計浸透量及び設計貯留量</Text>
      <Lines>
        <L>比浸透量 Kf = 0.014H + 1.287 = {f3(g.specificM2)} (m²)　　C = K1 × K2 × α = {CLOGGING_FACTOR} × {f1(g.groundwaterFactor)} × {f1(GRAVEL_SAFETY)} = {f3(g.factor)}</L>
        <L>設計浸透量 Q = C × k0 × Kf × S = {g.unitM3h.toFixed(4)} × {fi(input.planAreaM2)} = {f2(g.designM3h)} (m³/h) = {(g.designM3h / 3600).toFixed(4)} (m³/s)</L>
        <L>設計貯留量 V = S × hs × {f2(GRAVEL_POROSITY)} / {GRAVEL_CLOGGING_DIVISOR} = {f1(g.capacityM3)} (m³)　（空隙率 {GRAVEL_POROSITY * 100}%。目詰まりを見込み {GRAVEL_CLOGGING_DIVISOR} で除す）</L>
      </Lines>

      <Text style={styles.clause}>3) 貯留追跡計算{g.orifice ? '（浸透施設とオンサイト貯留の併用として扱う）' : '（貯留浸透モデル）'}</Text>
      <Lines>
        {g.orifice ? (
          <>
            <L>dV / dt = ( Qi - Q ) - Qo　（Qi ≤ Q のとき流入なし）。Qo(H) は調整池のオリフィスと同じ式による（C = {f2(g.orifice.coeff)}）。</L>
            <L>満杯後は、あふれた分を放流量に加えて調整池に流入させる。計算過程は{appendixRef}に示す。</L>
          </>
        ) : (
          <>
            <L>満杯になるまで　dV / dt = Qi - Q(H)、Qo = 0　　　満杯後　Qo = Qi - Q</L>
            <L>満杯後の流出量は調整池に流入させる。計算過程は{appendixRef}に示す。</L>
          </>
        )}
      </Lines>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="最大流入量" unit="m³/s" value={f3(g.peakInflowM3s)} />
        {g.orifice && <ItemRow item="オリフィス寸法 b × d" unit="m" value={`${f3(g.orifice.widthM)} × ${f3(g.orifice.heightM)}`}
          note={`${g.autoSized ? '自動設定' : '入力値'}（許容放流量 ${f3(g.allowableM3s ?? 0)} m³/s）`} />}
        {g.orifice && <ItemRow item="オリフィスからの最大放流量" unit="m³/s" value={f3(g.routing.maxOutflowM3s)} />}
        <ItemRow item="調整池への最大流出量" unit="m³/s" value={f3(g.peakOutflowM3s)} note={g.isFull ? '計画降雨の途中で満杯になる' : '満杯にならない'} />
        <ItemRow item="最大貯留量" unit="m³" value={g.storageM3.toLocaleString()} note={`湛水深 ${f3(g.routing.maxDepthM)} m`} last={g.orifice !== null} />
        {!g.orifice && <ItemRow item="降雨終了後の排水時間" unit="hr" value={g.drainMin === null ? '－' : f1(g.drainMin / 60)} note={g.drainMin === null ? '計算期間内に終わらない' : ''} last />}
      </View>
      <XYChart
        height={150} xMax={xMax} xStep={360} xLabel="時刻 t (min)" yLabel="流量 (m³/s)" yFmt={(v) => v.toFixed(2)}
        series={[
          { label: '流入量', points: pts.map((x) => ({ x: x.t, y: x.inflowM3s })) },
          { label: '流出量', points: pts.map((x) => ({ x: x.t, y: x.outflowM3s })), dashed: true },
        ]}
        legendPos="tr"
      />

      <Text style={styles.clause}>4) 調整池への効果</Text>
      <EffectTable name="砕石空隙貯留" rows={[
        ['調整池への最大流入量', 'm³/s', f3(peakInflowWithoutM3s), f3(exact.peakInflowM3s)],
        ['洪水調節容量', 'm³', without.toLocaleString(), r.floodStorageM3.toLocaleString()],
      ]} />
    </Page>
  )
}

// 降雨継続時間に、雨がやんだ後の1日を加えた範囲を描く
const timeAxis = ({ durationHours }: ExactResult) => ({ xMax: durationHours * 60 + 1440, xStep: durationHours > 24 ? 720 : 360 })

// 雨量・流量・水位・貯留量の時間変化（水位は池底から）
function timePanels(exact: ExactResult, waterDepthM: number) {
  const { rain, routing, concentrationTimeMin: tc, sedimentDepthM: bed } = exact
  const pts = routing.rows.filter((r) => r.t <= timeAxis(exact).xMax)
  const peakAt = pts.reduce((a, b) => (b.inflowM3s > a.inflowM3s ? b : a)).t
  const maxRain = rain[rain.length - 1]
  const vf = storageOf(routing)
  const rainPanel: TimePanel = {
    yLabel: '降雨強度 r (mm/hr)', yFmt: (v) => String(Math.round(v)), inverted: true,
    series: [{ label: 'r', points: [{ x: 0, y: 0 }, ...rain.flatMap((r, i) => [{ x: i * tc, y: r }, { x: (i + 1) * tc, y: r }]), { x: rain.length * tc, y: 0 }] }],
    marker: { x: rain.length * tc, y: maxRain, label: `最大 ${f1(maxRain)} mm/hr` },
  }
  const flowPanel: TimePanel = {
    yLabel: '流量 Q (m³/s)', yFmt: f2,
    series: [
      { label: '流入量 Qi', points: pts.map((r) => ({ x: r.t, y: r.inflowM3s })) },
      { label: '放流量 Qo', points: pts.map((r) => ({ x: r.t, y: r.outflowM3s })), dashed: true },
    ],
    marker: { x: peakAt, y: exact.peakInflowM3s, label: `Qi 最大 ${f3(exact.peakInflowM3s)} m³/s` },
  }
  // 敷高が低く線の下に文字が入らないときは、曲線と重ならないよう軸名に添える
  const multi = exact.orifices.length > 1
  const bedLabel = multi ? `オリフィス敷高 ${exact.orifices.map((o) => f2(o.sillM)).join('・')} m` : `オリフィス敷高（設計堆砂面） ${f2(bed)} m`
  const roomBelow = !multi && bed > niceScale(Math.max(waterDepthM, exact.highWaterDepthM)).max * 0.14
  const levelPanel: TimePanel = {
    yLabel: `水位 H (m)　池底から${roomBelow ? '' : `　　${bedLabel}`}`, yFmt: f1,
    series: [{ label: 'H', points: pts.map((r) => ({ x: r.t, y: bed + r.depthM })) }],
    levels: [
      { y: waterDepthM, label: `設計水深 ${f2(waterDepthM)} m`, below: waterDepthM > 0 && waterDepthM < bed },
      { y: bed, label: roomBelow ? bedLabel : '', below: bed <= waterDepthM },
      ...exact.orifices.filter((o) => o.stage > 1).map((o) => ({ y: o.sillM, label: '' })),
    ],
    marker: { x: routing.maxTimeMin, y: exact.highWaterDepthM, label: `最高水位 ${f2(exact.highWaterDepthM)} m` },
  }
  const volumePanel: TimePanel = {
    yLabel: '貯留量 V (m³)　堆砂量を除く', yFmt: (v) => Math.round(v).toLocaleString(),
    series: [{ label: 'V', points: pts.map((r) => ({ x: r.t, y: r.volumeM3 })) }],
    marker: { x: routing.maxTimeMin, y: vf, label: `Vmax = ${vf.toLocaleString()} m³ (t = ${fi(routing.maxTimeMin)} min)` },
  }
  return exact.orifices.length > 0 ? { rainPanel, flowPanel, levelPanel, volumePanel } : { rainPanel, flowPanel }
}

export function ExactCharts({ exact, allowableDischargeM3s, waterDepthM }: {
  exact: ExactResult; allowableDischargeM3s: number; waterDepthM: number
}) {
  return (
    <>
      <TimePanels panels={Object.values(timePanels(exact, waterDepthM))} panelHeight={154} {...timeAxis(exact)} xLabel="時刻 t (min)" />
      <Text style={[styles.calcLine, { marginLeft: 14, marginTop: 4 }]}>
        最大放流量 {f3(exact.routing.maxOutflowM3s)} (m³/s)　　許容放流量 Qa = {f3(allowableDischargeM3s)} (m³/s)
      </Text>
    </>
  )
}

// まとめページ用の小さいグラフ（雨量・流量・水位）
export function ExactMiniCharts({ exact, waterDepthM, width }: {
  exact: ExactResult; waterDepthM: number; width: number
}) {
  const { rainPanel, flowPanel, levelPanel } = timePanels(exact, waterDepthM)
  const { xMax, xStep } = timeAxis(exact)
  return <TimePanels panels={[rainPanel, flowPanel, ...(levelPanel ? [levelPanel] : [])]} width={width} panelHeight={92} xMax={xMax} xStep={xStep * 2} xLabel="時刻 t (min)" />
}

const periodName = (x: PeriodResult) => `1/${x.returnPeriodYears} 年`

// 確率年ごとの放流量（計画確率年より短い確率年を判定した場合）
export function PeriodsPage({ exact, areaHa, title, pageNo, appendix }: {
  exact: ExactResult; areaHa: number; title: string; pageNo: number; appendix: AppendixTable[]
}) {
  const { periods, orifices, concentrationTimeMin: tc } = exact
  const extra = periods.slice(1)
  const facilities = [exact.infiltration && '浸透施設', exact.onsite && 'オンサイト貯留施設', exact.gravel && '砕石空隙貯留浸透施設'].filter(Boolean).join('・')
  const failed = periods.filter((x) => !x.ok)
  const panels = extra.map((x): TimePanel => {
    const pts = x.routing.rows.filter((r) => r.t <= timeAxis(exact).xMax)
    return {
      yLabel: `${periodName(x)}　流量 Q (m³/s)　　許容放流量 ${f3(x.allowableM3s)} m³/s`, yFmt: f2,
      series: [
        { label: '流入量 Qi', points: pts.map((r) => ({ x: r.t, y: r.inflowM3s })) },
        { label: '放流量 Qo', points: pts.map((r) => ({ x: r.t, y: r.outflowM3s })), dashed: true },
      ],
      marker: { x: pts.reduce((a, b) => (b.inflowM3s > a.inflowM3s ? b : a)).t, y: x.peakInflowM3s, label: `Qi 最大 ${f3(x.peakInflowM3s)} m³/s` },
    }
  })
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>{title}</Text>

      <Text style={styles.clause}>1) 計算の条件</Text>
      <Lines>
        <L>計画確率年より短い確率年の降雨についても貯留追跡計算を行い、最大放流量をその確率年の許容放流量と比べる。</L>
        <L>池の形状、設計堆砂量及びオリフィスは、計画確率年の計算と同じとする。{facilities && `${facilities}の効果も同じ条件で見込む。`}</L>
        <L>計算過程は{appendix.filter((t) => t.key.startsWith('period')).map((t) => t.ref).join('、')}に示す。</L>
      </Lines>
      <Grid heads={['確率年', '降雨強度式\nr = a / (t^n + b)', '最大降雨強度\n(mm/hr)', '総雨量\n(mm)', '許容放流量 Qa\n(m³/s)', '許容放流比流量\n(m³/s/ha)']}
        weights={[0.7, 2.2, 1, 0.8, 1.1, 1.1]}
        rows={periods.map((x) => [
          periodName(x), `a=${x.coeff.a} b=${x.coeff.b} n=${x.coeff.n.toFixed(4)}`, f1(x.rain[x.rain.length - 1]),
          f1(x.rain.reduce((s, r) => s + (r * tc) / 60, 0)), f3(x.allowableM3s), f3(x.allowableM3s / areaHa),
        ])} />

      <Text style={styles.clause}>2) 計算結果及び判定</Text>
      <Grid heads={['確率年', '最大流入量\n(m³/s)', '最大放流量 Qo\n(m³/s)', '許容放流量 Qa\n(m³/s)', '最高水位\n池底から (m)', '最大貯留量\n(m³)', '判定']}
        weights={[0.7, 1, 1.1, 1.1, 1.1, 1, 0.6]}
        rows={periods.map((x) => [
          periodName(x), f3(x.peakInflowM3s), f3(x.routing.maxOutflowM3s), f3(x.allowableM3s),
          orifices.length > 0 ? f2(x.highWaterDepthM) : '－', Math.max(0, Math.ceil(x.routing.maxVolumeM3 - 1e-6)).toLocaleString(), x.ok ? 'OK' : 'NG',
        ])} />
      <Lines>
        <L>{failed.length === 0
          ? '∴ すべての確率年で、最大放流量は許容放流量以下である。'
          : `∴ ${failed.map(periodName).join('、')}確率の最大放流量が許容放流量を超過している。`}</L>
        {failed.length > 0 && <L>放流施設の見直しが必要である。</L>}
        <L>最大貯留量は堆砂量を除く値である。必要貯留量は、最も大きい{exact.governing === periods[0] ? `計画確率年（${periodName(periods[0])}）` : `${periodName(exact.governing)}確率（${storageOf(exact.governing.routing).toLocaleString()} m³）`}の値で決まる。</L>
      </Lines>

      <MiddleYears exact={exact} />
      <Text style={styles.clause}>{exact.middle.length > 0 ? 4 : 3}) 流入量及び放流量（計画確率年は前ページに示す）</Text>
      <TimePanels panels={panels} panelHeight={panels.length > 2 ? 88 : 112} {...timeAxis(exact)} xLabel="時刻 t (min)" />
    </Page>
  )
}

// 円形または複数段のオリフィスの式と、段ごとの放流量
function StagesBody({ orifices, levelM }: { orifices: PondOrifice[]; levelM: number }) {
  const has = (shape: PondOrifice['shape']) => orifices.some((o) => o.shape === shape)
  const multi = orifices.length > 1
  const flows = orifices.map((o) => stageDischarge(o, levelM))
  const heads = ['段', '形状', '敷高 (m)', '寸法 (m)', '個数', 'C', '水深 H (m)', 'Qo (m³/s)']
  const weights = [0.6, 0.7, 1, 1.5, 0.6, 0.6, 1.1, 1.1]
  const cells = [
    ...orifices.map((o, i) => [
      String(o.stage), ORIFICE_SHAPE_LABELS[o.shape], f2(o.sillM), orificeSize(o), String(o.count), f2(o.coeff),
      f3(Math.max(0, levelM - o.sillM)), f3(flows[i]),
    ]),
    ...(multi ? [['計', '', '', '', '', '', '', f3(flows.reduce((s, q) => s + q, 0))]] : []),
  ]
  return (
    <>
      <Text style={styles.clause}>1) オリフィス放流量</Text>
      <Lines>
        <L>H：オリフィスの敷高からの水深{multi ? '（段ごとに求め、全段の放流量を合計する）' : ''}</L>
        {has('rect') && (
          <>
            <L>矩形　H ≤ 1.2d の場合　　Qo = 1.8 ・ b ・ H^1.5</L>
            <L>　　　H ≥ 1.8d の場合　　Qo = C ・ b ・ d ・ √( 2g ( H - d / 2 ) )</L>
          </>
        )}
        {has('circle') && (
          <>
            <L>円形　H ≤ 1.2D の場合　　Qo = 1.5 × 1.8 × ∫ b(z) ・ √( H - z ) dz　（z = 0 ～ H と D の小さい方）</L>
            <L>　　　　　　　　　　　　　b(z) = 2√( z ( D - z ) )　（敷高から高さ z での円の幅）</L>
            <L>　　　H ≥ 1.8D の場合　　Qo = C ・ ( π D² / 4 ) ・ √( 2g ( H - D / 2 ) )</L>
          </>
        )}
        <L>上の2つの範囲の間は、両端の値を直線で結ぶ。</L>
        {has('circle') && <L>円形の H ≤ 1.2D の式は、県の資料に規定がないため、矩形の式を円の幅に合わせて積分したものである。</L>}
        <L>最高水位（池底から {f3(levelM)} m）のときの放流量を下表に示す。</L>
      </Lines>
      <View style={styles.table}>
        {[heads, ...cells].map((r, k) => (
          <View key={k} style={k === cells.length ? styles.rowLast : styles.row}>
            {r.map((v, i) => (
              <Text key={i} style={[
                k === 0 ? (i < 7 ? styles.nHead : styles.nHeadLast) : i < 7 ? styles.nCell : styles.nCellLast,
                { flex: weights[i] }, k === 0 ? { fontWeight: 'bold' } : {}, i < 2 ? { textAlign: 'center' } : {},
              ]}>{v}</Text>
            ))}
          </View>
        ))}
      </View>
    </>
  )
}

// 4.1 放流量計算
export function ExactDischargeSection({ exact, waterDepthM }: {
  exact: ExactResult; waterDepthM: number
}) {
  const { orifices, periods } = exact
  const { routing } = periods[0]
  const o = orifices.length === 1 && orifices[0].shape === 'rect' ? orifices[0] : null   // 矩形1段
  const h = routing.maxDepthM
  const { governing } = exact
  const depthOk = governing.highWaterDepthM <= waterDepthM + 0.005
  return (
    <>
      {o ? (
        <>
          <Text style={styles.clause}>1) オリフィス放流量　b = {f3(o.widthM)} (m)　d = {f3(o.heightM)} (m)　{o.count} 個　C = {f2(o.coeff)}</Text>
          <Lines>
            <L>H ≤ 1.2d の場合　　　　Qo = 1.8 ・ b ・ H^1.5</L>
            <L>1.2d {'<'} H {'<'} 1.8d の場合　 上下の式の値を直線で結ぶ</L>
            <L>H ≥ 1.8d の場合　　　　Qo = C ・ b ・ d ・ √( 2g ( H - d / 2 ) )</L>
            <L>最高水深 H = {f3(h)} (m) のとき</L>
            {h >= 1.8 * o.heightM && (
              <L>
                Qo = {f2(o.coeff)} × {f3(o.widthM)} × {f3(o.heightM)} × √( 2 × 9.81 × ( {f3(h)} - {f3(o.heightM)} / 2 ) ){o.count > 1 ? ` × ${o.count}` : ''} = {f3(routing.maxOutflowM3s)} (m³/s)
              </L>
            )}
            {h < 1.8 * o.heightM && <L>Qo = {f3(routing.maxOutflowM3s)} (m³/s)</L>}
          </Lines>
        </>
      ) : orifices.length > 0 ? <StagesBody orifices={orifices} levelM={exact.highWaterDepthM} />
        : <Lines><L>最大流入量が許容放流量以下のため、洪水調節用のオリフィスは計上しない。</L></Lines>}

      <Text style={styles.clause}>{orifices.length > 0 ? '2) ' : '1) '}放流量及び水位の判定</Text>
      <View style={styles.table}>
        <ItemHeader />
        {periods.map((x) => (
          <ItemRow key={x.returnPeriodYears} item={`放流量の判定${periods.length > 1 ? `（${periodName(x)}確率）` : ''}`} unit="－" value={x.ok ? 'OK' : 'NG'}
            note={`Qo = ${f3(x.routing.maxOutflowM3s)} ${x.ok ? '≤' : '>'} Qa = ${f3(x.allowableM3s)}`} />
        ))}
        <ItemRow item={`最高水位の判定（${governing === periods[0] ? '' : `${periodName(governing)}、`}池底から）`} unit="－" value={depthOk ? 'OK' : 'NG'}
          note={`${f2(governing.highWaterDepthM)} m ${depthOk ? '≤' : '>'} 設計水深 ${f2(waterDepthM)} m`} last />
      </View>
    </>
  )
}

// ============ 付表 ============
type TableKey = 'rain' | 'pond' | 'onsite' | 'gravel' | `period${number}`

interface TableSource {
  key: TableKey
  name: string
  notes?: string[]
  heads: string[]
  weights?: number[]            // 列幅の比（省略時は等幅）
  rows: string[][]
  rowsPerColumn: number
}

export interface AppendixTable extends TableSource {
  no: number
  title: string
  page: number                  // 始まるページ
  ref: string                   // 本文から参照するときの表記
}

// 計画降雨と流出量を求める途中の表（強い順）
function rainTable({ result: r }: GeneralDesign, exact: ExactResult): TableSource {
  const { rain, flows, concentrationTimeMin: tc, infiltration, onsite, gravel } = exact
  const storage = [onsite && 'オンサイト貯留施設', gravel && '砕石空隙貯留浸透施設'].filter(Boolean).join('・')
  return {
    key: 'rain', name: '降雨強度及び流出量計算表', rowsPerColumn: 43,
    notes: [
      `rk = k ・ r(t) - ( k - 1 ) ・ r( t - tc )　　Q = 1/360 ・ f ・ rk ・ A　　（tc = ${f1(tc)} min、f = ${f3(r.runoff)}、A = ${f3(r.basinAreaHa)} ha）`,
      `強い順に示す。後方集中型では k = 1 の降雨を最後に置く。「時刻」は、その降雨が終わる時刻である。`,
      ...(infiltration || storage ? [
        [infiltration && "Q' は浸透施設の効果を見込んだ流出量。", storage && `${storage}の効果は含まない。`].filter(Boolean).join(''),
      ] : []),
    ],
    heads: ['k', 't = k・tc\n(min)', 'r(t)\n(mm/hr)', 'k ・ r(t)\n(mm/hr)', 'rk\n(mm/hr)', 'Q\n(m³/s)', ...(infiltration ? ["Q'\n(m³/s)"] : []), '時刻\n(min)'],
    weights: [0.6, 1, 1, 1.25, 1, 0.9, ...(infiltration ? [0.9] : []), 0.9],
    rows: rainfallSteps(rain, tc).map((s) => [
      String(s.k), fi(s.t), f2(s.meanMmhr), f2(s.cumulative), f2(s.stepMmhr),
      f3(calcPeakFlow(r.runoff, s.stepMmhr, r.basinAreaHa)),
      ...(infiltration ? [f3(flows[rain.length - s.k])] : []),
      fi(s.endMin),
    ]),
  }
}

// 貯留追跡計算の数値表。extra は降雨時間ごとの流量（流入の内訳）
function routingTable(key: TableKey, name: string, rows: RoutingRow[], extra: { head: string; values: number[] }[]): TableSource {
  return {
    key, name, rowsPerColumn: 46,
    heads: [
      '時刻 t\n(min)', '降雨 r\n(mm/hr)', ...extra.map((e) => `${e.head}\n(m³/s)`),
      '流入 Qi\n(m³/s)', '放流 Qo\n(m³/s)', '水深 H\n(m)', '貯留量 V\n(m³)',
    ],
    rows: rows.map((r, i) => [
      fi(r.t), f2(r.rainMmhr), ...extra.map((e) => f3(e.values[i] ?? 0)),
      f3(r.inflowM3s), f3(r.outflowM3s), f3(r.depthM), f1(r.volumeM3),
    ]),
  }
}

// 付表の一覧。貯留追跡計算は、流入が終わる時刻までの値を載せる
export function appendixTables(general: GeneralDesign, exact: ExactResult, firstPage: number): AppendixTable[] {
  const n = exact.rain.length + 1
  const { onsite, gravel } = exact
  const split = (useOnsite: boolean) => {
    const z = exact.infiltration?.zones.find((x) => x.onsite === useOnsite)
    return z ? [{ head: '処理 Q1', values: z.flows.treated }, { head: '無処理Q2', values: z.flows.untreated }] : []
  }
  const onsiteRows = onsite?.design.routing.rows.slice(1, n + 1) ?? []
  const gravelRows = gravel?.design.routing.rows.slice(1, n + 1) ?? []
  const outflowOf = (rows: RoutingRow[]) => rows.map((r) => r.outflowM3s)
  const sources = [
    rainTable(general, exact),
    routingTable('pond', '貯留追跡計算結果', exact.routing.rows.slice(1, n + 1), onsite || gravel ? [
      { head: '直接流入', values: exact.directFlows },
      ...(onsite ? [{ head: 'ｵﾝｻｲﾄ', values: outflowOf(onsiteRows) }] : []),
      ...(gravel ? [{ head: '砕石', values: outflowOf(gravelRows) }] : []),
    ] : split(false)),
    ...(onsite ? [routingTable('onsite', 'オンサイト貯留施設の貯留追跡計算結果', onsiteRows, split(true))] : []),
    ...(gravel ? [routingTable('gravel', '砕石空隙貯留浸透施設の貯留追跡計算結果', gravelRows,
      [{ head: '浸透 Q', values: gravel.design.infiltrationRows.slice(1, n + 1) }])] : []),
    ...exact.periods.slice(1).map((x) =>
      routingTable(`period${x.returnPeriodYears}`, `貯留追跡計算結果（${periodName(x)}確率）`, x.routing.rows.slice(1, n + 1), [])),
  ]
  let page = firstPage
  return sources.map((s, i) => {
    const table = { ...s, no: i + 1, title: `付表${i + 1} ${s.name}`, page, ref: `付表${i + 1}（${page} ページ）` }
    page += Math.ceil(s.rows.length / (s.rowsPerColumn * 2))
    return table
  })
}

const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n))

// 付表の数値表（1ページ2段組）
export function AppendixPages({ tables }: { tables: AppendixTable[] }) {
  return <>{tables.map((t) => <TablePages key={t.key} table={t} />)}</>
}

function TablePages({ table: { title, notes, heads, weights, rows, rowsPerColumn, page: firstPage } }: { table: AppendixTable }) {
  const wide = heads.length > 6
  const last = heads.length - 1
  const width = (i: number) => (weights ? { flex: weights[i] } : {})
  const cell = { fontSize: 7, paddingVertical: 0.2, ...(wide ? { paddingHorizontal: 2 } : {}) }
  const headCell = { fontSize: wide ? 6 : 7, fontWeight: 'bold' as const, ...(wide ? { paddingHorizontal: 0 } : {}) }
  return (
    <>
      {chunk(rows, rowsPerColumn * 2).map((page, p) => (
        <Page key={p} size="A4" style={styles.page}>
          <PageChrome pageNo={firstPage + p} />
          <Text style={styles.sectionTitle}>{title}{p > 0 ? '（続き）' : ''}</Text>
          {notes && p === 0 && <View style={{ marginBottom: 4 }}>{notes.map((t) => <Text key={t} style={{ fontSize: 7.5 }}>{t}</Text>)}</View>}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            {chunk(page, rowsPerColumn).map((col, c) => (
              <View key={c} style={[styles.table, { width: 241, marginRight: c === 0 ? 8 : 0 }]}>
                <View style={styles.row}>
                  {heads.map((t, i) => <Text key={t} style={[i < last ? styles.nHead : styles.nHeadLast, headCell, width(i)]}>{t}</Text>)}
                </View>
                {col.map((r, i) => (
                  <View key={r[0]} style={i === col.length - 1 ? styles.rowLast : styles.row}>
                    {r.map((v, j) => <Text key={j} style={[j < last ? styles.nCell : styles.nCellLast, cell, width(j)]}>{v}</Text>)}
                  </View>
                ))}
              </View>
            ))}
          </View>
        </Page>
      ))}
    </>
  )
}
