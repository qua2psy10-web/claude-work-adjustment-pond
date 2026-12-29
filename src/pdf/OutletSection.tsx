import { Text, View } from '@react-pdf/renderer'
import type { OutletResult } from '../calc/outlet'
import { ItemHeader, ItemRow, styles } from './PondReportPDF'

const f3 = (n: number) => n.toFixed(3)

// 4.3 放流管
export function OutletSection({ outlet: o }: { outlet: OutletResult }) {
  const shaft = o.spillwayFlowM3s > 0
  return (
    <>
      <Text style={styles.sectionTitle}>4.3 放流管</Text>
      <View style={styles.calcBlock}>
        {shaft && <Text style={styles.calcLine}>設計流量 Q = {f3(o.baseFlowM3s)} + {f3(o.spillwayFlowM3s)} = {f3(o.flowM3s)} (m³/s)　（放流量 + 立坑型洪水吐きの設計流量）</Text>}
        {!shaft && <Text style={styles.calcLine}>設計流量 Q = {f3(o.flowM3s)} (m³/s)　　勾配 I = 1/{o.slopeInv}　　粗度係数 n = {o.roughness}</Text>}
        {shaft && <Text style={styles.calcLine}>勾配 I = 1/{o.slopeInv}　　粗度係数 n = {o.roughness}</Text>}
        <Text style={styles.calcLine}>自由水面を保つため、流水断面積を管の断面積の 3/4 として内径を求める。</Text>
        <Text style={styles.calcLine}>
          D = ( n ・ Q / ( 0.262 ・ I^1/2 ) )^3/8 = ( {o.roughness} × {f3(o.flowM3s)} / ( 0.262 × (1/{o.slopeInv})^1/2 ) )^3/8 = {f3(o.requiredM)} (m)
        </Text>
      </View>
      <View style={styles.table}>
        <ItemHeader />
        <ItemRow item="採用する内径" unit="mm" value={String(o.diameterMm)} note={`${o.autoSized ? '条件を満たす最小の呼び径' : '入力値'}${o.minDiameterMm > 0 ? `　最小管径 ${o.minDiameterMm.toLocaleString()} mm` : ''}`} />
        <ItemRow item="水深（等流）" unit="m" value={o.flow ? f3(o.flow.depthM) : '－'}
          note={o.flow ? `流水断面積の割合 ${(o.flow.areaRatio * 100).toFixed(0)} %　流速 ${o.flow.velocityMs.toFixed(2)} m/s` : '自由水面を保てない'} />
        <ItemRow item="口径の判定" unit="－" value={o.ok ? 'OK' : 'NG'}
          note={o.diameterMm < o.minDiameterMm ? `最小管径 ${o.minDiameterMm.toLocaleString()} mm を下回る` : `${f3(o.diameterMm / 1000)} m ${o.ok ? '≥' : '<'} ${f3(o.requiredM)} m`} last />
      </View>
      <View style={styles.calcBlock}>
        <Text style={styles.calcLine}>放流管ののみ口には、管内の気圧を保つため給気管（標準 φ{o.airPipeMm} mm）を設ける。</Text>
      </View>
    </>
  )
}
