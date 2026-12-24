import { Page, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'
import type { ExactResult, GeneralDesign } from '../calc/general'
import { ItemHeader, ItemRow, PageChrome, styles } from './PondReportPDF'
import { XYChart } from './charts'
import { CLOGGING_FACTOR, FACILITY_TYPES } from '../calc/infiltration'

const f1 = (n: number) => n.toFixed(1)
const f2 = (n: number) => n.toFixed(2)
const f3 = (n: number) => n.toFixed(3)
const fi = (n: number) => Math.round(n).toLocaleString()

const orificeSize = (exact: ExactResult) =>
  exact.orifice ? `${f3(exact.orifice.widthM)} × ${f3(exact.orifice.heightM)}` : '－'
export const orificeLabel = (exact: ExactResult) =>
  exact.orifice ? `${orificeSize(exact)} / ${exact.orifice.count}` : '－'

const Lines = ({ children }: { children: ReactNode }) => <View style={styles.calcBlock}>{children}</View>
const L = ({ children }: { children: ReactNode }) => <Text style={styles.calcLine}>{children}</Text>

// 必要調節容量（貯留追跡計算）の計算条件と結果
export function ExactStorageBody({ general, exact, allowableDischargeM3s, appendixPage }: {
  general: GeneralDesign; exact: ExactResult; allowableDischargeM3s: number; appendixPage: number
}) {
  const { result: r } = general
  const { routing, rain, concentrationTimeMin: tc } = exact
  const total = rain.reduce((s, x) => s + (x * tc) / 60, 0)
  return (
    <>
      <Text style={styles.clause}>3) 計画降雨（後方集中型）</Text>
      <Lines>
        <L>降雨継続時間を 24 時間とし、洪水到達時間 tc = {f1(tc)} (min) ごとの降雨強度を小さい順に並べ、最後に最大値を置く。</L>
        <L>rk = k × r(k ・ tc) - ( k - 1 ) × r(( k - 1 ) ・ tc)　（k = 1 ～ {rain.length}）</L>
        <L>最大降雨強度 = {f2(rain[rain.length - 1])} (mm/hr)　　総雨量 = {f1(total)} (mm)</L>
      </Lines>

      <Text style={styles.clause}>4) 流入ハイドログラフ（合理式連続モデル）</Text>
      <Lines>
        <L>各降雨による流出を、底辺 2tc、頂点 Q = 1/360 ・ f ・ rk ・ A の三角形とし、これを重ね合わせる。</L>
        {exact.infiltration && <L>浸透処理区域と無処理区域に分け、浸透施設の効果を見込む（2.2 による）。</L>}
        <L>最大流入量 = {f3(exact.peakInflowM3s)} (m³/s)</L>
      </Lines>

      <Text style={styles.clause}>5) 貯留追跡計算（厳密計算法）</Text>
      <Lines>
        <L>dV / dt = Qi - Qo　（流入量と放流量の差を、中央差分により 1 分以下の間隔で計算する）</L>
        <L>V(H) は 3.1 の池形状から求める。設計堆砂量 Vs = {fi(r.sedimentM3)} (m³) が池底にたまるものとし、</L>
        <L>その上面（池底から {f2(exact.sedimentDepthM)} m）をオリフィスの敷高とする。</L>
        <L>放流量 Qo(H) は 4.1 による。計算過程は付表（{appendixPage} ページ）に示す。</L>
      </Lines>
      {!exact.orifice && <Lines><L>最大流入量が許容放流量以下のため、洪水調節は不要である。</L></Lines>}

      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="最大流入量" unit="m³/s" value={f3(exact.peakInflowM3s)} />
        <ItemRow item="最大放流量" unit="m³/s" value={f3(routing.maxOutflowM3s)} note={`許容放流量 ${f3(allowableDischargeM3s)}`} />
        <ItemRow item="オリフィス寸法 b × d" unit="m" value={orificeSize(exact)}
          note={!exact.orifice ? '' : exact.autoSized ? '許容放流量以下となる最大寸法' : '入力値'} />
        <ItemRow item="最高水深（敷高から）" unit="m" value={f3(routing.maxDepthM)} />
        <ItemRow item="最高水位となる時刻" unit="min" value={fi(routing.maxTimeMin)} />
        <ItemRow item="洪水調節容量 Vf" unit="m³" value={r.floodStorageM3.toLocaleString()} note="貯留量の最大値" last />
      </View>
      <Lines>
        <L>設計堆砂量 Vs = {r.sedimentM3.toLocaleString()} (m³)　（2.1 による）</L>
        <L>∴ 必要貯留量 V = Vf + Vs = {r.requiredStorageM3.toLocaleString()} (m³)</L>
      </Lines>
    </>
  )
}

// 2.2 浸透施設（設計浸透量・設計浸透強度・流出抑制効果）
export function InfiltrationPage({ general, exact, pageNo }: { general: GeneralDesign; exact: ExactResult; pageNo: number }) {
  if (!exact.infiltration) return null
  const { design: d, flows, floodStorageWithoutM3: without } = exact.infiltration
  const { result: r } = general
  const total = exact.rain.reduce((s, x) => s + (x * exact.concentrationTimeMin) / 60, 0)
  const runoffDepth = (qs: number[]) => qs.reduce((s, q) => s + q, 0) * exact.concentrationTimeMin * 60 / (r.basinAreaHa * 10)
  const heads = ['施設', '幅 W\n(m)', '水頭 H\n(m)', '比浸透量\n(m²)', '係数 C', '単位設計浸透量\n(m³/h)', '数量', '浸透量\n(m³/h)']
  const flex = (i: number) => ({ flex: i === 0 ? 1.7 : i === 5 ? 1.4 : 1, fontSize: 8 })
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
        {d.facilities.map(({ facility: f, specificM2, factor, unitM3h, totalM3h }, k) => {
          const other = f.type === 'other'
          const cells = [
            other ? 'その他' : FACILITY_TYPES[f.type].label,
            f.type === 'pit' || f.type === 'trench' ? f2(f.widthM) : '－',
            other ? '－' : f2(f.headM), other ? '－' : f3(specificM2), other ? '－' : f3(factor),
            unitM3h.toFixed(4), `${f.quantity.toLocaleString()} ${FACILITY_TYPES[f.type].unit}`, f2(totalM3h),
          ]
          return (
            <View key={k} style={styles.row}>
              {cells.map((c, i) => <Text key={i} style={[i < 7 ? styles.nCell : styles.nCellLast, flex(i), { paddingVertical: 2 }, i === 0 ? { textAlign: 'left' } : {}]}>{c}</Text>)}
            </View>
          )
        })}
        <View style={styles.rowLast}>
          <Text style={[styles.nCell, { flex: 8.1, fontSize: 8, paddingVertical: 2 }]}>設計浸透量 計</Text>
          <Text style={[styles.nCellLast, { fontSize: 8, paddingVertical: 2 }]}>{f2(d.designM3h)}</Text>
        </View>
      </View>

      <Text style={styles.clause}>2) 流域の区分</Text>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="浸透処理区域　面積 A1" unit="ha" value={f3(d.treatedHa)} note={`浸透処理面積率 ${f1((d.treatedHa / r.basinAreaHa) * 100)} %`} />
        <ItemRow item="浸透処理区域　流出率 f1" unit="－" value={f3(d.treatedRunoff)} />
        <ItemRow item="無処理区域　面積 A2" unit="ha" value={f3(d.untreatedHa)} />
        <ItemRow item="無処理区域　流出率 f2" unit="－" value={d.untreatedHa > 0 ? f3(d.untreatedRunoff) : '－'} last />
      </View>
      <Lines>
        <L>設計浸透強度 Ir = 設計浸透量 / ( A1 × 10 ) = {f2(d.designM3h)} / ( {f3(d.treatedHa)} × 10 ) = {f2(d.intensityMmhr)} (mm/hr)</L>
        {r.runoff < r.runoffRaw && <L>流出率は、合成流出係数の上限（{f1(r.runoff)}）に合わせて両区域とも {f3(r.runoff / r.runoffRaw)} 倍に補正した値である。</L>}
      </Lines>

      <Text style={styles.clause}>3) 流出量（有効降雨モデル）</Text>
      <Lines>
        <L>浸透処理区域　Q1 = 1/360 ・ ( f1 ・ r - Ir ) ・ A1　（f1 ・ r ≤ Ir のとき Q1 = 0）</L>
        <L>無処理区域　　Q2 = 1/360 ・ f2 ・ r ・ A2</L>
        <L>調整池への流入量　Qi = Q1 + Q2</L>
        <L>浸透施設の空隙にたまる量は見込まない。余水吐の設計流量にも浸透施設の効果は見込まない。</L>
      </Lines>

      <Text style={styles.clause}>4) 流出抑制効果</Text>
      <View style={styles.table}>
        <View style={styles.row}>
          <Text style={[styles.cItem, styles.hCell]}>項目</Text>
          <Text style={[styles.cUnit, styles.hCell]}>単位</Text>
          <Text style={[styles.cValue, styles.hCell]}>浸透施設なし</Text>
          <Text style={[styles.cValue, styles.hCell, { borderRightWidth: 0 }]}>浸透施設あり</Text>
        </View>
        {[
          ['最大流入量', 'm³/s', f3(r.peakFlowM3s), f3(exact.peakInflowM3s)],
          ['総雨量に対する流出率', '－', f3(r.runoff), f3((runoffDepth(flows.treated) + runoffDepth(flows.untreated)) / total)],
          ['洪水調節容量', 'm³', without.toLocaleString(), r.floodStorageM3.toLocaleString()],
        ].map(([item, unit, a, b], i) => (
          <View key={item} style={i === 2 ? styles.rowLast : styles.row}>
            <Text style={styles.cItem}>{item}</Text>
            <Text style={styles.cUnit}>{unit}</Text>
            <Text style={styles.cValue}>{a}</Text>
            <Text style={[styles.cValue, { borderRightWidth: 0 }]}>{b}</Text>
          </View>
        ))}
      </View>
    </Page>
  )
}

// ハイドログラフ・貯留量の時間変化
export function ExactCharts({ general, exact, allowableDischargeM3s }: {
  general: GeneralDesign; exact: ExactResult; allowableDischargeM3s: number
}) {
  const { rows, maxTimeMin } = exact.routing
  const xMax = 2880
  const pts = rows.filter((r) => r.t <= xMax)
  const vf = general.result.floodStorageM3
  return (
    <>
      <Text style={styles.clause}>1) 流入量及び放流量（ハイドログラフ）</Text>
      <XYChart
        xMax={xMax} xStep={360} xLabel="時刻 t (min)" yLabel="流量 (m³/s)" yFmt={(v) => v.toFixed(2)}
        series={[
          { label: '流入量 Qi', points: pts.map((r) => ({ x: r.t, y: r.inflowM3s })) },
          { label: '放流量 Qo', points: pts.map((r) => ({ x: r.t, y: r.outflowM3s })), dashed: true },
        ]}
        legendPos="tr"
      />
      <Text style={[styles.calcLine, { marginLeft: 14, marginBottom: 8 }]}>
        最大放流量 {f3(exact.routing.maxOutflowM3s)} (m³/s)　　許容放流量 Qa = {f3(allowableDischargeM3s)} (m³/s)
      </Text>
      {exact.orifice && (
        <>
          <Text style={styles.clause}>2) 貯留量の時間変化</Text>
          <XYChart
            xMax={xMax} xStep={360} xLabel="時刻 t (min)" yLabel="貯留量 (m³)" yFmt={(v) => Math.round(v).toLocaleString()}
            series={[{ label: '貯留量 V(t)', points: pts.map((r) => ({ x: r.t, y: r.volumeM3 })) }]}
            marker={{ x: maxTimeMin, y: vf, label: `Vmax = ${vf.toLocaleString()} m³ (t = ${fi(maxTimeMin)} min)` }}
            legendPos="tl"
          />
        </>
      )}
    </>
  )
}

// 4.1 放流量計算
export function ExactDischargeSection({ exact, allowableDischargeM3s, waterDepthM }: {
  exact: ExactResult; allowableDischargeM3s: number; waterDepthM: number
}) {
  const { orifice: o, routing } = exact
  const h = routing.maxDepthM
  const ok = routing.maxOutflowM3s <= allowableDischargeM3s + 1e-9
  const depthOk = exact.highWaterDepthM <= waterDepthM + 0.005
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
      ) : <Lines><L>最大流入量が許容放流量以下のため、洪水調節用のオリフィスは計上しない。</L></Lines>}

      <Text style={styles.clause}>{o ? '2) ' : '1) '}放流量及び水位の判定</Text>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="放流量の判定" unit="－" value={ok ? 'OK' : 'NG'}
          note={`Qo = ${f3(routing.maxOutflowM3s)} ${ok ? '≤' : '>'} Qa = ${f3(allowableDischargeM3s)}`} />
        <ItemRow item="最高水位の判定（池底から）" unit="－" value={depthOk ? 'OK' : 'NG'}
          note={`${f2(exact.highWaterDepthM)} m ${depthOk ? '≤' : '>'} 設計水深 ${f2(waterDepthM)} m`} last />
      </View>
    </>
  )
}

const ROWS_PER_COLUMN = 46

// 付表に載せる行（流入が終わる時刻まで）
const tableRows = (exact: ExactResult) => exact.routing.rows.slice(1, exact.rain.length + 2)

// 付表 貯留追跡計算の数値表（1ページ2段組）
export function ExactTablePages({ exact, firstPage }: { exact: ExactResult; firstPage: number }) {
  const rows = tableRows(exact)
  const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n))
  const zones = exact.infiltration?.flows
  const cell = { fontSize: 7, paddingVertical: 0.2, ...(zones ? { paddingHorizontal: 2 } : {}) }
  const heads = [
    '時刻 t\n(min)', '降雨 r\n(mm/hr)', ...(zones ? ['処理 Q1\n(m³/s)', '無処理Q2\n(m³/s)'] : []),
    '流入 Qi\n(m³/s)', '放流 Qo\n(m³/s)', '水深 H\n(m)', '貯留量 V\n(m³)',
  ]
  const last = heads.length - 1
  return (
    <>
      {chunk(rows, ROWS_PER_COLUMN * 2).map((page, p) => (
        <Page key={p} size="A4" style={styles.page}>
          <PageChrome pageNo={firstPage + p} />
          <Text style={styles.sectionTitle}>付表 貯留追跡計算結果{p > 0 ? '（続き）' : ''}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            {chunk(page, ROWS_PER_COLUMN).map((col, c) => (
              <View key={c} style={[styles.table, { width: 241, marginRight: c === 0 ? 8 : 0 }]}>
                <View style={styles.row}>
                  {heads.map((t, i) => (
                    <Text key={t} style={[i < last ? styles.nHead : styles.nHeadLast, { fontSize: zones ? 6 : 7, fontWeight: 'bold', ...(zones ? { paddingHorizontal: 0 } : {}) }]}>{t}</Text>
                  ))}
                </View>
                {col.map((r, i) => (
                  <View key={r.t} style={i === col.length - 1 ? styles.rowLast : styles.row}>
                    {[
                      fi(r.t), f2(r.rainMmhr),
                      ...(zones ? [f3(zones.treated[p * ROWS_PER_COLUMN * 2 + c * ROWS_PER_COLUMN + i] ?? 0), f3(zones.untreated[p * ROWS_PER_COLUMN * 2 + c * ROWS_PER_COLUMN + i] ?? 0)] : []),
                      f3(r.inflowM3s), f3(r.outflowM3s), f3(r.depthM), f1(r.volumeM3),
                    ].map((v, j) => (
                      <Text key={j} style={[j < last ? styles.nCell : styles.nCellLast, cell]}>{v}</Text>
                    ))}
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
