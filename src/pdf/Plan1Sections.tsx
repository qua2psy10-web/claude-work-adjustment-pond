import { Text, View } from '@react-pdf/renderer'
import type { GeneralDesign } from '../calc/general'
import { orificeSize } from '../calc/orifice'
import type { Plan1Result } from '../calc/plan1'
import { ItemHeader, ItemRow, styles } from './PondReportPDF'

const f3 = (n: number) => n.toFixed(3)
const f2 = (n: number) => n.toFixed(2)
const fi = (n: number) => Math.round(n).toLocaleString()

// 必要調節容量（雨水排水計画その１）
export function Plan1StorageBody({ general, plan1 }: { general: GeneralDesign; plan1: Plan1Result }) {
  const { result: r } = general
  return (
    <>
      <Text style={styles.clause}>3) 必要調節容量（手引 第4条 雨水排水計画その１）</Text>
      <View style={styles.calcBlock}>
        <Text style={styles.calcLine}>地域別の必要洪水調節容量（図4-1） v = {fi(plan1.area.rate)} (m³/ha)</Text>
        <Text style={styles.calcLine}>Vf = v × A = {fi(plan1.area.rate)} × {f3(r.basinAreaHa)} = {fi(r.floodStorageM3)} (m³)</Text>
        <Text style={styles.calcLine}>設計堆砂量 Vs = {fi(r.sedimentM3)} (m³)　（2.1 による）</Text>
        <Text style={styles.calcLine}>∴ 必要貯留量 V = Vf + Vs = {fi(r.requiredStorageM3)} (m³)</Text>
      </View>
      <Text style={styles.calcLine}>　2) の計画流出量は参考値であり、必要調節容量の算定には用いない。</Text>
    </>
  )
}

export function Plan1DischargeSection({ plan1, waterDepthM }: { plan1: Plan1Result; waterDepthM: number }) {
  const { orifice: o, headM: h, maxOutflowM3s: q, allowableM3s: qa } = plan1
  const circle = o.shape === 'circle', full = h >= 1.8 * o.heightM, ok = waterDepthM > 0 && q <= qa + 1e-9
  const many = o.count > 1 ? ` × ${o.count}` : ''
  return (
    <>
      <Text style={styles.clause}>1) オリフィス放流量　{circle ? `D = ${f3(o.widthM)} (m)` : `b = ${f3(o.widthM)} (m)　d = ${f3(o.heightM)} (m)`}　{o.count} 個　C = {f2(o.coeff)}</Text>
      <View style={styles.calcBlock}>
        <Text style={styles.calcLine}>敷高（設計堆砂面、池底から） {f3(o.sillM)} (m)　　計画高水位（池底から） {f2(waterDepthM)} (m)</Text>
        <Text style={styles.calcLine}>敷高から計画高水位までの水深 h = {f3(h)} (m)</Text>
        {full ? (
          <>
            <Text style={styles.calcLine}>Qo = C ・ a ・ √( 2g ( h - D / 2 ) )　（a：オリフィスの断面積、D：オリフィスの高さ）</Text>
            <Text style={styles.calcLine}>
              Qo = {f2(o.coeff)} × {circle ? `π/4 × ${f3(o.widthM)}²` : `${f3(o.widthM)} × ${f3(o.heightM)}`} × √( 2 × 9.81 × ( {f3(h)} - {f3(o.heightM)} / 2 ) ){many} = {f3(q)} (m³/s)
            </Text>
          </>
        ) : (
          <Text style={styles.calcLine}>
            h {'<'} 1.8D のため、手引の解説（5-8）式{circle ? 'を円の幅で積分した式' : ''}による。　Qo = {f3(q)} (m³/s)
          </Text>
        )}
      </View>
      <Text style={styles.clause}>2) 放流量の判定</Text>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="オリフィス寸法" unit="m" value={orificeSize(o)} note={plan1.autoSized ? '許容放流量以下となる最大の寸法（1mm 単位）' : ''} />
        <ItemRow item="放流量の判定" unit="－" value={ok ? 'OK' : 'NG'} note={waterDepthM > 0 ? `Qo = ${f3(q)} ${ok ? '≤' : '>'} Qa = ${f3(qa)}` : '設計水深が未入力'} last />
      </View>
    </>
  )
}
