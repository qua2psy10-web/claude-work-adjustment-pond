import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import './PondReportPDF'   // フォントの登録
import type { TochigiForm } from '../calc/tochigiForm'

// 栃木県の参考様式4「調整池計画諸元一覧表」（手引の様式の欄の構成と文言にそろえる）

const B = 0.6
const W = { group: 46, item: 80, unit: 58, pond: 98, blank: 86, note: 115 }
const ROW_H = 30
const s = StyleSheet.create({
  page: { paddingTop: 50, paddingHorizontal: 56, fontSize: 9, fontFamily: 'NotoSansJP', color: '#000', lineHeight: 1.35 },
  title: { textAlign: 'center', fontSize: 12, letterSpacing: 3, marginTop: 2, marginBottom: 6 },
  table: { borderTopWidth: B, borderLeftWidth: B, borderColor: '#000', width: Object.values(W).reduce((a, b) => a + b) },
  row: { flexDirection: 'row' },
  cell: { borderRightWidth: B, borderBottomWidth: B, borderColor: '#000', paddingHorizontal: 3, justifyContent: 'center' },
})

function Cell({ w, h = ROW_H, size, left, children }: { w: number; h?: number; size?: number; left?: boolean; children?: string }) {
  return (
    <View style={[s.cell, { width: w, height: h }]}>
      <Text style={{ textAlign: left ? 'left' : 'center', ...(size ? { fontSize: size } : {}) }}>{children || '\u00a0'}</Text>
    </View>
  )
}

// 長い入力は文字を小さくして欄に収める
const fit = (text: string) => (Math.max(...text.split('\n').map((l) => l.length)) > 20 ? 6.5 : text.length > 9 ? 8 : undefined)

export function TochigiFormPDF({ projectName, form }: { projectName: string; form: TochigiForm }) {
  return (
    <Document title={`調整池計画諸元一覧表　${projectName}`}>
      <Page size="A4" style={s.page}>
        <Text>［参考様式４］</Text>
        <Text style={s.title}>調整池計画諸元一覧表</Text>
        <View style={s.table}>
          <View style={s.row}>
            <Cell w={W.group + W.item}>項　　　　目</Cell><Cell w={W.unit}>単　位</Cell>
            <Cell w={W.pond} size={fit(form.pondName)}>{form.pondName}</Cell><Cell w={W.blank} /><Cell w={W.note}>備　　考</Cell>
          </View>
          {form.sections.map(({ title, rows }) => (
            <View key={title} style={s.row}>
              {title !== '' && <Cell w={W.group} h={ROW_H * rows.length} size={title.includes('（') ? 7 : undefined}>{title}</Cell>}
              <View>
                {rows.map((r) => (
                  <View key={r.item} style={s.row}>
                    <Cell w={title === '' ? W.group + W.item : W.item}>{r.item}</Cell><Cell w={W.unit}>{r.unit}</Cell>
                    <Cell w={W.pond} size={fit(r.value)}>{r.value}</Cell><Cell w={W.blank} /><Cell w={W.note} size={7} left>{r.note}</Cell>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      </Page>
    </Document>
  )
}
