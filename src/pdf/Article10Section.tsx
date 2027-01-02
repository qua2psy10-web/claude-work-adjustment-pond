import { Page, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'
import { OVER_72_HOURS, type Article10Plan } from '../calc/article10'
import type { ExactResult } from '../calc/general'
import { Grid, SplitGrid } from './ExactSections'
import { PageChrome, styles } from './PondReportPDF'

const f2 = (n: number) => n.toFixed(2)
const f3 = (n: number) => n.toFixed(3)

export const ARTICLE10_TITLE = '2.2 洪水調節の条件（技術基準 第10条）'

const Lines = ({ children }: { children: ReactNode }) => <View style={styles.calcBlock}>{children}</View>
const L = ({ children }: { children: ReactNode }) => <Text style={styles.calcLine}>{children}</Text>

// 2.2 開発前のピーク流量と、確率年ごとの許容放流量・降雨継続時間
export function Article10Page({ plan: p, exact, pageNo }: { plan: Article10Plan; exact: ExactResult; pageNo: number }) {
  const over = p.capacityM3s >= p.planPeakM3s
  const [lower, upper] = exact.orifices
  return (
    <Page size="A4" style={styles.page}>
      <PageChrome pageNo={pageNo} />
      <Text style={styles.sectionTitle}>{ARTICLE10_TITLE}</Text>

      <Text style={styles.clause}>1) 開発前のピーク流量</Text>
      <Lines>
        <L>合理式　Q0 = 1/360 ・ f0 ・ r0 ・ A</L>
        <L>開発前の流出係数 f0 = {f2(p.preRunoff)}　　開発前の洪水到達時間 = {p.preTimeMin} (min)　　A = {f3(p.areaHa)} (ha)</L>
      </Lines>
      <SplitGrid maxRows={13} heads={['確率年', '降雨強度式\nr = a / (t^n + b)', '降雨強度 r0\n(mm/hr)', '開発前 Q0\n(m³/s)']} weights={[0.9, 2.4, 1.2, 1.2]}
        rows={p.years.map((y) => [`1/${y.returnPeriodYears} 年`, `a=${y.coeff.a} b=${y.coeff.b} n=${y.coeff.n.toFixed(4)}`, f2(y.intensityMmhr), f3(y.peakM3s)])} />

      <Text style={styles.clause}>2) 確率年ごとの許容放流量</Text>
      <Lines>
        <L>下流の流過能力 Qc = {f3(p.capacityM3s)} (m³/s)</L>
        {p.lowYears === null ? (
          <L>{over
            ? `Qc が 1/${p.planYears} 年確率の Q0 以上のため、1/${p.planYears} 年確率の洪水を Q0 まで調節する。`
            : `Qc に相当する開発前の確率年が 1/${p.planYears} 年に近いため、安全側として 1/${p.planYears} 年確率まで Qc 以下に調節する（第10条(3)）。`}</L>
        ) : (
          <>
            <L>{p.lowYears === 3
              ? '第10条(1) により、1/3 年確率の洪水までを Qc 以下に調節する。'
              : `Qc が 1/3 年確率の Q0 より大きいため、第10条(3) により 1/${p.lowYears} 年確率の洪水までを Qc 以下に調節する。`}</L>
            {p.lowYears > 3 && <L>（1/{p.lowYears} 年は、式のある確率年のうち Q0 が Qc 以上となる最も短いもの）</L>}
            <L>第10条(2) により、1/{p.planYears} 年確率の洪水を開発前のピーク流量 Q0 以下に調節する。</L>
          </>
        )}
      </Lines>
      <Grid heads={['確率年', '許容放流量\n(m³/s)', '根拠']} weights={[0.8, 1, 3]}
        rows={[
          ...(p.lowYears === null ? [] : [[`1/${p.lowYears} 年`, f3(p.capacityM3s), '下流の流過能力 Qc']]),
          [`1/${p.planYears} 年`, f3(p.planAllowableM3s), p.lowYears === null && !over ? '下流の流過能力 Qc' : '開発前のピーク流量 Q0'],
        ]} />

      <Text style={styles.clause}>3) 降雨継続時間</Text>
      <Lines>
        <L>Qc の比流量 q = {f3(p.capacityM3s)} / {f3(p.areaHa)} × 100 = {f2(p.specificDischarge)} (m³/s/km²)</L>
        <L>設計の手引き 表-5（q ≥ 2.0：24時間、2.0 {'>'} q ≥ 1.5：48時間、1.5 {'>'} q ≥ 1.0：72時間、q {'<'} 1.0：72時間超）により、</L>
        <L>降雨継続時間を {p.durationHours} 時間とする。{p.durationHours === OVER_72_HOURS && '（72時間を超える値の定めがないため、本計算で仮定した）'}</L>
      </Lines>

      <Text style={styles.clause}>4) 放流施設の決め方</Text>
      <Lines>
        {!lower ? <L>最大流入量が許容放流量以下のため、洪水調節は不要である。</L>
          : !upper || p.lowYears === null ? <L>1段のオリフィスで、上記の許容放流量をすべて満たすように調節する。</L> : (
            <>
              <L>1/{p.lowYears} 年確率の洪水は、下段のオリフィスだけで Qc 以下に調節する（第10条の解説(5)）。</L>
              <L>{exact.upperAuto?.sill ? '上段の敷高は、そのときの最高水位以上（1 cm 単位で切り上げ）とする。' : `上段の敷高は ${f2(upper.sillM)} (m) とする（入力値）。`}</L>
              <L>1/{p.planYears} 年確率の洪水は、下段と上段の放流量の合計を Q0 以下に調節する（第10条の解説(6)）。</L>
              {exact.upperAuto?.size && <L>上段の寸法は、間の確率年を含むすべての確率年で許容放流量以下となる最大のものとする。</L>}
            </>
          )}
      </Lines>
    </Page>
  )
}

// 間の確率年で、開発前のピーク流量を超えないかの確認（確率年ごとの放流量のページに載せる）
export function MiddleYears({ exact }: { exact: ExactResult }) {
  if (exact.middle.length === 0) return null
  const ng = exact.middle.filter((x) => !x.ok)
  return (
    <>
      <Text style={styles.clause}>3) 間の確率年の確認（第10条の解説(6)）</Text>
      <SplitGrid maxRows={8} heads={['確率年', '最大放流量\nQo (m³/s)', '開発前 Q0\n(m³/s)', '最高水位\n池底から (m)', '確認']} weights={[0.9, 1.2, 1.1, 1.3, 0.8]}
        rows={[...exact.middle].reverse().map((x) => [
          `1/${x.returnPeriodYears} 年`, f3(x.routing.maxOutflowM3s), f3(x.allowableM3s), exact.orifices.length > 0 ? f2(x.highWaterDepthM) : '－', x.ok ? 'OK' : '超過',
        ])} />
      <Lines>
        <L>{ng.length === 0 ? '∴ 間の確率年でも、最大放流量は開発前のピーク流量以下である。'
          : '間の確率年で開発前のピーク流量を超えている。上段のオリフィスの見直しが必要である。'}</L>
      </Lines>
    </>
  )
}
