import { Circle, G, Page, Polygon, Polyline, Svg, Text, View } from '@react-pdf/renderer'
import { FONT_SIZE, type Drawing } from '../drawings/sheet'
import type { PondDrawings } from '../drawings/pond'
import type { WorksDrawings } from '../drawings/works'
import { PageChrome, styles } from './PondReportPDF'

const FONT = { fontFamily: 'NotoSansJP', fontSize: FONT_SIZE }

export function DrawingPdf({ drawing }: { drawing: Drawing }) {
  return (
    <Svg width={drawing.width} height={drawing.height}>
      {drawing.shapes.map((s, i) => {
        if (s.kind === 'text') {
          const text = <Text key={i} x={s.x} y={s.y} textAnchor={s.anchor} style={FONT}>{s.text}</Text>
          return s.vertical ? <G key={i} transform={`rotate(-90 ${s.x} ${s.y})`}>{text}</G> : text
        }
        const line = { fill: s.fill ?? 'none', ...(s.width > 0 ? { stroke: '#000', strokeWidth: s.width } : {}) }
        if (s.kind === 'circle') return <Circle key={i} cx={s.x} cy={s.y} r={s.r} {...line} />
        const points = s.points.map((p) => p.join(',')).join(' ')
        return s.closed
          ? <Polygon key={i} points={points} strokeDasharray={s.dash} {...line} />
          : <Polyline key={i} points={points} strokeDasharray={s.dash} {...line} />
      })}
    </Svg>
  )
}

function Figures({ figures, notes }: { figures: { title: string; drawing: Drawing | null }[]; notes: string[] }) {
  return (
    <>
      {figures.flatMap((f) => (f.drawing ? [{ title: f.title, drawing: f.drawing }] : [])).map(({ title, drawing }, i) => (
        <View key={title} wrap={false}>
          <Text style={[styles.clause, { marginTop: 5 }]}>{i + 1}) {title}　　{drawing.scale}</Text>
          <DrawingPdf drawing={drawing} />
        </View>
      ))}
      <View style={{ marginTop: 6, marginHorizontal: 8, fontSize: 8 }}>
        {notes.map((n) => <Text key={n} style={styles.calcLine}>※ {n}</Text>)}
      </View>
    </>
  )
}

export const POND_NOTES = [
  '高さは池底を 0.00 m とした値である。形状は容量計算と同じく、法面を両側面だけに設け、上下流の端を鉛直とした。',
  '放流施設と余水吐の位置は計算で定めていないため、仮に下流側の端に描いている。',
]

// 6章 図面（2ページ）
export function DrawingPages({ pond, works, pageNo }: { pond: PondDrawings | null; works: WorksDrawings | null; pageNo: number }) {
  const missing = <Text style={styles.clause}>※ 池の寸法が未入力のため、図面を描けません。</Text>
  return (
    <>
      <Page size="A4" style={styles.page}>
        <PageChrome pageNo={pageNo} />
        <Text style={styles.chapterTitle}>6章 図面</Text>
        <Text style={styles.sectionTitle}>6.1 調整池平面図・断面図</Text>
        {pond ? (
          <Figures notes={['縮尺は A4 に原寸で印刷したときの値である。', ...POND_NOTES]} figures={[
            { title: '平面図', drawing: pond.plan }, { title: '横断図（A－A）', drawing: pond.cross }, { title: '縦断図（B－B）', drawing: pond.long },
          ]} />
        ) : missing}
      </Page>
      <Page size="A4" style={styles.page}>
        <PageChrome pageNo={pageNo + 1} />
        <Text style={styles.sectionTitle}>6.2 放流施設構造図</Text>
        {works ? (
          <Figures notes={[...works.warnings.map((n) => `要確認：${n}`), ...works.notes]} figures={[
            { title: '正面図（池側から見る）', drawing: works.front }, { title: '断面図', drawing: works.side }, { title: '余水吐 越流部正面図', drawing: works.spillway },
          ]} />
        ) : missing}
      </Page>
    </>
  )
}
