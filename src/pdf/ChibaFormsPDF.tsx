import type { ReactNode } from 'react'
import { Document, Line, Page, Polyline, Rect, StyleSheet, Svg, Text, Text as SvgText, View } from '@react-pdf/renderer'
import './PondReportPDF'   // フォントの登録
import {
  ONSITE_TYPE_LABELS, type ChibaForms, type ChibaFormsInput, type QuantityKey, type ZoneRow,
} from '../calc/chibaForms'

// 千葉県の雨水排水計画の様式-1～8（手引の巻末様式の欄の構成と文言にそろえる）

const B = 0.6
const s = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 34, paddingHorizontal: 50, fontSize: 8.5, fontFamily: 'NotoSansJP', color: '#000', lineHeight: 1.4 },
  title: { flexDirection: 'row', marginBottom: 8, fontSize: 10.5 },
  table: { borderTopWidth: B, borderLeftWidth: B, borderColor: '#000' },
  row: { flexDirection: 'row' },
  cell: { borderRightWidth: B, borderBottomWidth: B, borderColor: '#000', paddingHorizontal: 3, paddingVertical: 2, justifyContent: 'center' },
  h: { marginTop: 12, marginBottom: 4 },
  sub: { marginLeft: 12, marginTop: 6, marginBottom: 3 },
  line: { marginLeft: 24, marginBottom: 3 },
  note: { fontSize: 7.5, marginTop: 4 },
})

type Align = 'left' | 'center' | 'right'
function Cell({ w, flex, align = 'left', size, minH, children }: {
  w?: number; flex?: number; align?: Align; size?: number; minH?: number; children?: ReactNode
}) {
  return (
    <View style={[s.cell, w !== undefined ? { width: w } : { flex: flex ?? 1 }, minH ? { minHeight: minH } : {}]}>
      <Text style={{ textAlign: align, ...(size ? { fontSize: size } : {}) }}>{children || '\u00a0'}</Text>
    </View>
  )
}
const Row = ({ children }: { children: ReactNode }) => <View style={s.row} wrap={false}>{children}</View>
// 入力された文章。改行ごとに段落を分ける
const Lines = ({ text }: { text: string }) => (
  <>{text.split(/\r?\n/).map((t, i) => <Text key={i} style={{ fontSize: 8.5, lineHeight: 1.7 }}>{t || '\u00a0'}</Text>)}</>
)
const Table = ({ children, w }: { children: ReactNode; w?: number }) => <View style={[s.table, w ? { width: w } : {}]}>{children}</View>

function FormPage({ no, title, children }: { no: string; title: string; children: ReactNode }) {
  return (
    <Page size="A4" style={s.page}>
      <View style={s.title}><Text style={{ width: 90 }}>様式－{no}</Text><Text>{title}</Text></View>
      {children}
    </Page>
  )
}

const Notes = ({ items, label = '注' }: { items: string[]; label?: string }) => (
  <View style={s.note}>
    {items.map((t, i) => (
      <View key={i} style={{ flexDirection: 'row' }}>
        <Text style={{ width: 20 }}>{i === 0 ? label : ''}</Text>
        <Text style={{ width: 14 }}>{items.length > 1 || label === '注' ? `${i + 1})` : ''}</Text>
        <Text style={{ flex: 1 }}>{t}</Text>
      </View>
    ))}
  </View>
)

const Choice = ({ on, children }: { on: boolean; children: ReactNode }) => (
  <View style={[s.line, { flexDirection: 'row' }]}>
    <Text style={{ width: 34 }}>{on ? '（ ○ ）' : '（　　）'}</Text><Text style={{ flex: 1 }}>{children}</Text>
  </View>
)

// 項目・単位・数量・備考の表。group のある行は左に見出しの列を付ける
interface ItemDef { label: string; unit: string; value: string; note?: string; wide?: boolean }
interface GroupDef { group?: string; items: ItemDef[] }
const ITEM_W = 150, GROUP_W = 46, UNIT_W = 40, VALUE_W = 92

function ItemTable({ groups, size = 7.5 }: { groups: GroupDef[]; size?: number }) {
  const line = (d: ItemDef, w: number, key: number) => (
    <View key={key} style={s.row}>
      <Cell w={w} size={size}>{d.label}</Cell>
      <Cell w={UNIT_W} align="center" size={size}>{d.unit}</Cell>
      {d.wide ? <Cell size={size}>{d.value}</Cell> : (
        <>
          <Cell w={VALUE_W} align="center" size={size}>{d.value}</Cell>
          <Cell size={6.8}>{d.note ?? ''}</Cell>
        </>
      )}
    </View>
  )
  return (
    <>
      <Row>
        <Cell w={ITEM_W} align="center" size={size}>項　目</Cell><Cell w={UNIT_W} align="center" size={size}>単位</Cell>
        <Cell w={VALUE_W} align="center" size={size}>数　量</Cell><Cell align="center" size={size}>備　考</Cell>
      </Row>
      {groups.map((g, i) => (g.group ? (
        <View key={i} style={s.row} wrap={false}>
          <Cell w={GROUP_W} size={size}>{g.group}</Cell>
          <View style={{ flex: 1 }}>{g.items.map((d, j) => line(d, ITEM_W - GROUP_W, j))}</View>
        </View>
      ) : g.items.map((d, j) => line(d, ITEM_W, i * 100 + j))))}
    </>
  )
}

function Form1({ x, name, f }: { x: ChibaFormsInput; name: string; f: ChibaForms['form1'] }) {
  const L = 72
  return (
    <FormPage no="1" title="開発計画と雨水排水計画の概要">
      <Table>
        <Row><Cell w={L}>開発地区名称</Cell><Cell flex={1.6}>{name}</Cell><Cell w={60}>開発面積</Cell><Cell align="right">{f.developedHa}　(ha)</Cell></Row>
        <Row><Cell w={L}>開発の目的</Cell><Cell>{x.purpose}</Cell></Row>
        <Row><Cell w={L}>開発事業者名</Cell><Cell flex={1.1}>{x.developer}</Cell><Cell w={50}>施工期間</Cell><Cell flex={1.3} align="center">{x.periodFrom}　～　{x.periodTo}</Cell></Row>
        <View style={s.row}>
          <Cell w={L}>設計担当者</Cell>
          <View style={{ flex: 1 }}>
            <Row><Cell w={54}>会社名</Cell><Cell flex={1.2}>{x.company}</Cell><Cell w={42}>所　属</Cell><Cell flex={1.5}>{x.department}</Cell></Row>
            <Row><Cell w={54}>担当者氏名</Cell><Cell flex={1.2}>{x.designer}</Cell><Cell w={42}>連絡先</Cell><Cell flex={1.5}>{`TEL ${x.tel}\nE-mail ${x.email}`}</Cell></Row>
          </View>
        </View>
        <Row><Cell w={L}>開発地区所在地</Cell><Cell>{x.address}</Cell></Row>
        <View style={s.row}>
          <Cell w={L}>{'開発前の地目\n別面積（ha）'}</Cell>
          <View style={{ flex: 1 }}>
            <Row>{['山林原野', '田　畑', '宅　地', 'その他', '公共用地', '計'].map((t) => <Cell key={t} align="center">{t}</Cell>)}</Row>
            <Row>{f.before.map((t, i) => <Cell key={i} align="center">{t}</Cell>)}</Row>
          </View>
        </View>
        <View style={s.row}>
          <Cell w={L}>{'開発後の\n土地利用計画'}</Cell>
          <View style={[s.cell, { flex: 1, minHeight: 130, justifyContent: 'flex-start' }]}>
            <Text style={{ marginBottom: 4 }}>宅地、商業用地、公共用地（道路、公園、河川、調整池等）の土地利用別面積</Text>
            {f.landUse.length > 0 && (
              <View style={{ marginLeft: 40 }}>
                <Table w={300}>
                  <Row><Cell align="center">土地利用</Cell><Cell align="center">面　積 （ha）</Cell><Cell align="center">割　合 （％）</Cell></Row>
                  {f.landUse.map((r, i) => <Row key={i}><Cell align="center">{r.name}</Cell><Cell align="center">{r.area}</Cell><Cell align="center">{r.ratio}</Cell></Row>)}
                  <Row><Cell align="center">合　計</Cell><Cell align="center">{f.landUseTotal}</Cell><Cell align="center">100.0</Cell></Row>
                </Table>
              </View>
            )}
          </View>
        </View>
        <Row><Cell w={L}>放流先河川名</Cell><Cell>{x.river}</Cell><Cell w={50}>管 理 者</Cell><Cell>{x.riverManager}</Cell></Row>
        <Row><Cell w={L}>放流先水路名</Cell><Cell>{x.channel}</Cell><Cell w={50}>管 理 者</Cell><Cell>{x.channelManager}</Cell></Row>
        <View style={[s.cell, { minHeight: 190, justifyContent: 'flex-start' }]}>
          <Text style={{ marginBottom: 4 }}>（雨水排水計画の概要）</Text>
          <Lines text={x.overview} />
        </View>
      </Table>
      <Notes items={[
        '開発地区雨水排水計画概要図を添付する。同図には事業区域、直接流出域、放流先河川水路、調整池、オンサイト貯留施設、浸透施設の配置を記載する。',
        '放流先河川の流域と開発地区の関係図を添付する。様式－３により河川の流下能力の検討を行う場合は、同図に対象とした調査区間及び横断の位置を記載する。',
      ]} />
    </FormPage>
  )
}

const blank = (v: string, n = 8) => v || '　'.repeat(n)

// その1では「3．」に記入しない（暫定調整池またはその2の場合の欄）
function Form2({ x: input, f: form, plan1 }: { x: ChibaFormsInput; f: ChibaForms['form2']; plan1: boolean }) {
  const x: ChibaFormsInput = plan1 ? { ...input, directKind: '', qcBasis: '' } : input
  const f = plan1 ? { ...form, qc: '', region: '', years: '', formula: '' } : form
  return (
    <FormPage no="2" title="雨水排水計画の方針と前提条件">
      <Text style={s.h}>１．雨水排水計画の必要性の判定</Text>
      <Text style={s.line}>河川の計画降雨による開発地区からの流出量の比流量　q ＝ {blank(f.q)} (m³/s/ha)</Text>
      <Text style={s.line}>放流先河川の流下能力の比流量（許容放流比流量）　qc ＝ {blank(f.qc)} (m³/s/ha)</Text>

      <Text style={s.h}>２．雨水排水計画の方針（該当項目の（　）に○をつける）</Text>
      <Choice on={false}>qc≧q であるため河川に直接放流する。</Choice>
      <Choice on={!plan1 && x.policy === 'temporary'}>概ね 10 年以内で放流先河川の改修が完了する予定であるため、暫定調整池を計画する。</Choice>
      <Choice on={false}>開発者自ら河川改修を実施する（別途協議）。</Choice>
      <Choice on={plan1}>雨水排水計画その１により調整池を計画する。</Choice>
      <Choice on={!plan1 && x.policy === 'plan2'}>雨水排水計画その２により雨水流出抑制施設を計画する。</Choice>

      <Text style={s.h}>３．雨水流出抑制施設の計画方針と前提条件</Text>
      <Text style={s.sub}>（暫定調整池、又は、雨水排水計画その２により計画する場合に記入する）</Text>
      <Text style={s.sub}>(1)確率降雨強度式</Text>
      <Text style={s.line}>分割地区名　　{f.region}</Text>
      <Text style={s.line}>年超過確率　　{f.years}</Text>
      <Text style={s.line}>降雨強度式　　r ＝ a / ( t^n + b ) ＝ {f.formula}</Text>
      <Text style={s.sub}>(2)雨水が下流河川に直接流出する区域の有無（該当項目の（　）に○をつける）</Text>
      <Choice on={x.directKind === 'altered'}>地形や土地利用の改変が行われる直接流出域がある。</Choice>
      <Choice on={x.directKind === 'unaltered'}>地形や土地利用の改変が行われない直接流出域がある。</Choice>
      <Choice on={x.directKind === 'none'}>直接流出域なし。</Choice>
      <Text style={s.sub}>(3)導入する雨水流出抑制施設（該当項目の（　）に○をつける）</Text>
      <Choice on={!plan1}>調整池（暫定調整池を含む）</Choice>
      <Choice on={f.hasInfiltration}>浸透施設（貯留浸透施設を含む）</Choice>
      <Choice on={f.hasOnsite}>オンサイト貯留施設</Choice>
      <Text style={s.sub}>(4)放流先河川への許容放流比流量の考え方（該当項目の（　）に○をつけ、許容放流比流量の値を記入する）</Text>
      <Choice on={x.qcBasis === 'capacity'}>放流先河川の流下能力から算定（許容放流比流量＝ {blank(x.qcBasis === 'capacity' ? f.qcAdopted : '', 5)} m³/s/ha）</Choice>
      <Choice on={x.qcBasis === 'minimum'}>地域毎に定めた許容放流量の下限値を使用（許容放流比流量＝ {blank(x.qcBasis === 'minimum' ? f.qcAdopted : '', 5)} m³/s/ha）</Choice>
    </FormPage>
  )
}

function Form3({ f }: { f: NonNullable<ChibaForms['form3']> }) {
  const heads = ['断面\n番号', '川幅\nB\n(m)', '断面積\nA\n(m²)', '潤辺長\nP\n(m)', '径深\nR=A/P\n(m)', '河床\n勾配\nI', '粗度\n係数\nn', '流速\nV\n(m/s)', '流量\nQ=A・V\n(m³/s)', '流域面積\nCA\n(km²)', '比流量\nqc=Q/CA\n(m³/s/km²)']
  const rows = [...f.sections, ...Array.from({ length: Math.max(0, 8 - f.sections.length) }, () => heads.map(() => ''))]
  const uses = [...f.table, ...Array.from({ length: Math.max(0, 5 - f.table.length) }, () => ['', '', '', ''])]
  return (
    <FormPage no="3" title="放流先河川流下能力と開発地区からの流出量計算書">
      <Text style={{ marginBottom: 3 }}>(1)放流先河川の流下能力計算書</Text>
      <Table>
        <Row>{heads.map((h) => <Cell key={h} align="center" size={6.8}>{h}</Cell>)}</Row>
        {rows.map((r, i) => <Row key={i}>{r.map((c, j) => <Cell key={j} align="center" size={7.2}>{c}</Cell>)}</Row>)}
      </Table>
      <Text style={{ marginTop: 4 }}>許容放流比流量 ＝ {blank(f.minimum)} (m³/s/km²)</Text>
      <Notes items={[
        'V = R^(2/3)・I^(1/2) / n。粗度係数 n は、一般水路、素堀水路 n=0.035、護岸構造の河道 n=0.03、三面張水路 n=0.025 とする。これ以外の状況については改定新版建設省河川砂防技術基準(案)（平成 9 年 10 月）によるものとする。許容放流比流量 qc は、原則として上記計算書による比流量の最小値とする。',
        '流下能力の計算に用いた放流先河川の縦断横断図を添付する。調査地点は事前に管理者と調整するものとする。',
      ]} />
      <Text style={s.h}>(2)河川計画規模の降雨による開発地区からの流出量計算書</Text>
      <Text style={s.line}>集水面積（開発面積） A ＝ {f.areaHa} (ha)</Text>
      <Text style={s.line}>流出係数 f ＝ 不浸透面積率 × 1.0 ＋ （ 1.0 － 不浸透面積率 ） × 0.6</Text>
      <Text style={s.line}>　　　　　 ＝ {f.rate} × 1.0 ＋ （ 1.0 － {f.rate} ） × 0.6 ＝ {f.f}</Text>
      <Text style={{ textAlign: 'center', marginBottom: 2 }}>不浸透域面積率計算表</Text>
      <View style={{ marginLeft: 50 }}>
        <Table w={390}>
          <Row>{['土地利用', '面　積 (ha)', '不浸透面積 (ha)', '不浸透面積率'].map((h) => <Cell key={h} align="center">{h}</Cell>)}</Row>
          {uses.map((r, i) => <Row key={i}>{r.map((c, j) => <Cell key={j} align="center">{c}</Cell>)}</Row>)}
          <Row><Cell align="center">計</Cell><Cell align="center">① {f.total[0]}</Cell><Cell align="center">② {f.total[1]}</Cell><Cell align="center">②／①＝ {f.total[2]}</Cell></Row>
        </Table>
      </View>
      <Notes label="注）" items={['不浸透面積率は、土地利用計画から想定される道路、屋根、水面等の面積から算定する。']} />
      <Text style={[s.line, { marginTop: 6 }]}>洪水到達時間 tc ＝ L / ( 60・V ) ＋ t1 ＝ {blank(f.tcFormula)} ＝ {f.tc} (分)</Text>
      <Text style={[s.line, { fontSize: 7.2, marginLeft: 36 }]}>L：開発区域から排水先河川合流点までの流路延長(m)　V：洪水流出速度(m/s)　I：開発地区内排水路勾配　t1：斜面流入時間 5～10分</Text>
      <View style={{ marginLeft: 50, marginBottom: 4 }}>
        <Table w={390}>
          <Row>{['流路勾配 I', '1/100 以上', '1/100～1/200', '1/200 以下'].map((c) => <Cell key={c} align="center">{c}</Cell>)}</Row>
          <Row>{['洪水流出速度 V', '3.5', '3.0', '2.1'].map((c) => <Cell key={c} align="center">{c}</Cell>)}</Row>
        </Table>
      </View>
      <Text style={s.line}>放流先河川の計画規模（年超過確率 ＝ 1 / {blank(f.years, 3)}）</Text>
      <Text style={s.line}>降雨強度式 r ＝ a / ( tc^n + b ) ＝ {blank(f.rainFormula)} ＝ {blank(f.r, 4)} (mm/h)</Text>
      <Text style={s.line}>河川の計画降雨による開発地区からの流出量 Q ＝ f・r・A / 360 ＝ {blank(f.qFormula)} ＝ {blank(f.flow, 4)} (m³/s)</Text>
      <Text style={s.line}>上記流出量の比流量 q ＝ Q / A ＝ {blank(f.flow, 4)} / {f.flow && `( ${f.areaHa} / 100 )`} ＝ {blank(f.specific, 4)} (m³/s/km²)</Text>
    </FormPage>
  )
}

const ORIFICE_NOTE = 'オリフィス断面積 a=Qc/(C√(2g(h-D/2)))'
const ORIFICE_NOTE2 = 'C：流量係数 0.6～0.8、h：敷高から HWL までの水深、D：オリフィスの高さ(m)'

// 様式-4 と 5(1) に共通する行
const spillwayItems = (f: ChibaForms['form5'], sillLabel: string): ItemDef[] => [
  { label: '降雨強度 r', unit: 'mm/h', value: f.spillR, note: `年超過確率 1/200 降雨強度式（分割地区名）\n${f.spillFormula}` },
  { label: '設計洪水流量 Q', unit: 'm³/s', value: f.spillQ, note: 'Q=1.2・(f・r・A/360)　（Qc は差し引かない）' },
  { label: 'タイプ', unit: '－', value: f.spillType, note: '越流堤型、立坑型' },
  { label: '形状寸法　越流堤型', unit: 'm', value: f.weirSize, note: '越流堤型 L=Q/(1.8・H^(3/2))　L：越流堤の延長(m)' },
  { label: '形状寸法　立坑型', unit: 'm', value: f.shaftSize, note: '立坑型 R=Q/(1.8・2π・H^(3/2))　R：立坑の半径(m)' },
  { label: sillLabel, unit: 'TP.m', value: f.spillSill, note: 'H：越流水深（=HHWL-HWL）(m)' },
]
const totalGroups = (f: ChibaForms['form5']): GroupDef[] => [
  { group: '調整池\n総容量', items: [
    { label: '工事中', unit: 'm³', value: f.totalWork, note: '=洪水調節容量＋工事中設計堆積土砂量' },
    { label: '完成後', unit: 'm³', value: f.totalDone, note: '=洪水調節容量＋完成後設計堆積土砂量' },
  ] },
  { items: [
    { label: '堤体天端高', unit: 'TP.m', value: f.crest }, { label: '堤体高', unit: 'm', value: f.damHeight, note: '基礎地盤からの高さ' },
    { label: '余裕高', unit: 'm', value: f.freeboard },
  ] },
]

function Form5({ x, f }: { x: ChibaFormsInput; f: ChibaForms['form5'] }) {
  const groups: GroupDef[] = [
    { group: '集水面積', items: [
      { label: '開発地区内集水面積 A1', unit: 'ha', value: f.a1 }, { label: '地区外流入面積 A2', unit: 'ha', value: f.a2 }, { label: '計　A', unit: 'ha', value: f.a },
    ] },
    { items: [
      { label: '直接流出域面積', unit: 'ha', value: f.direct, note: '注1)' },
      { label: '直接流出域面積率', unit: '％', value: f.directRate, note: '=直接流出域面積/開発面積' },
    ] },
    { group: '浸透施設', items: [
      { label: '浸透処理面積', unit: 'ha', value: f.treated, note: '貯留浸透施設への集水面積' },
      { label: '浸透処理面積率', unit: '％', value: f.treatedRate, note: '=貯留浸透施設への集水面積／開発地区内集水面積 A1' },
      { label: '平均浸透強度', unit: 'mm/h', value: f.meanInfiltration, note: '=設計浸透量／開発地区内集水面積 A1' },
      { label: '貯留量', unit: 'm³', value: f.gravelStorage, note: '=貯留浸透施設の貯留量' },
    ] },
    { items: [
      { label: 'オンサイト貯留施設貯留量', unit: 'm³', value: f.onsiteStorage },
      { label: '計画年超過確率', unit: '年', value: f.years },
      { label: '降雨強度式（分割地区名）', unit: '－', value: f.formula, wide: true },
      { label: '流出率　f', unit: '－', value: f.f, note: '不浸透域 f=1.0、浸透域 f=0.6 として算定する' },
      { label: '洪水到達時間　tc', unit: '分', value: f.tc },
    ] },
    { group: '許　容\n放流量', items: [
      { label: '放流比流量 qc', unit: 'm³/s/ha', value: f.qc, note: '下流河川・水路の流下能力から算定する' },
      { label: '許容放流量 Qc', unit: 'm³/s', value: f.allowable, note: '=qc（m³/s/ha）×A' },
    ] },
    { items: [{ label: '調整池必要洪水調節容量', unit: 'm³', value: f.required, note: '浸透施設、オンサイト貯留施設の効果を評価した値' }] },
    { group: '放流施設', items: [
      { label: 'オリフィス形状寸法', unit: 'm', value: f.orifice, note: ORIFICE_NOTE },
      { label: 'オリフィス敷高', unit: 'TP.m', value: f.orificeSill, note: ORIFICE_NOTE2 },
    ] },
    { group: '洪水吐き\n注2)', items: [
      ...spillwayItems(f, '洪水吐き敷高'),
    ] },
    { items: [
      { label: '設計洪水位 HHWL', unit: 'TP.m', value: f.hhwl }, { label: '計画高水位 HWL', unit: 'TP.m', value: f.hwl },
      { label: '調整池水面積　F', unit: 'm²', value: f.surface, note: 'HWL における水面積' },
      { label: '洪水調節容量　V', unit: 'm³', value: f.volume, note: '水位容量曲線による HWL における容量' },
      { label: '単位面積当たり調節容量', unit: 'm³/ha', value: f.volumePerHa, note: '=V/A' },
    ] },
    { group: '設計堆積\n土砂量', items: [{ label: '工事中', unit: 'm³', value: f.sedimentWork }, { label: '完成後', unit: 'm³', value: f.sedimentDone }] },
    ...totalGroups(f),
  ]
  return (
    <FormPage no="5(1)" title="第５条 雨水排水計画その２による調整池計画諸元">
      <Table>
        <Row><Cell w={70} size={7.5}>調整池名称</Cell><Cell size={7.5}>{x.pondName}</Cell><Cell w={60} size={7.5}>放流河川名</Cell><Cell size={7.5}>{x.river}</Cell></Row>
        <ItemTable groups={groups} />
      </Table>
      <Notes items={[
        '直接流出域がある場合は、直接流出域からのピーク流出量、調整池からの許容放流比流量の算定値等を記載した資料を添付する。',
        '堀込み式調整池で溢水しても破堤の恐れのない場合は洪水吐きは不要となる。',
        '浸透施設及びオンサイト貯留施設を併用する場合は、様式－６及び様式－７も作成する。',
      ]} />
    </FormPage>
  )
}

function Form4({ x, f, rate }: { x: ChibaFormsInput; f: ChibaForms['form5']; rate: string }) {
  const groups: GroupDef[] = [
    { group: '集水面積', items: [
      { label: '開発地区内集水面積 A1', unit: 'ha', value: f.a1 }, { label: '地区外流入面積 A2', unit: 'ha', value: f.a2 }, { label: '計　A', unit: 'ha', value: f.a },
    ] },
    { items: [
      { label: '直接流出域面積', unit: 'ha', value: f.direct, note: '注1)' },
      { label: '直接流出域面積率', unit: '％', value: f.directRate, note: '=直接流出域面積/開発面積' },
      { label: '必要洪水調節容量', unit: 'm³', value: f.required, note: `=単位必要洪水調節容量（${rate} m³/ha）×A` },
    ] },
    { group: '設計堆積\n土砂量', items: [{ label: '工事中', unit: 'm³', value: f.sedimentWork }, { label: '完成後', unit: 'm³', value: f.sedimentDone }] },
    { group: '放流施設', items: [
      { label: '許容放流量 Qc', unit: 'm³/s', value: f.allowable, note: '=0.025（m³/s/ha）×A' },
      { label: 'オリフィス形状寸法', unit: 'm', value: f.orifice, note: ORIFICE_NOTE },
      { label: 'オリフィス敷高', unit: 'TP.m', value: f.orificeSill, note: ORIFICE_NOTE2 },
    ] },
    { group: '洪水吐き\n注2)', items: [
      { label: '流出係数　f', unit: '－', value: f.f, note: '不浸透域 f=1.0、浸透域 f=0.6 として算定する' },
      { label: '到達時間　tc', unit: '分', value: f.tc },
      ...spillwayItems(f, '洪水吐き越流部敷高'),
    ] },
    { items: [
      { label: '設計洪水位 HHWL', unit: 'TP.m', value: f.hhwl }, { label: '計画高水位 HWL', unit: 'TP.m', value: f.hwl },
      { label: '調整池水面積', unit: 'm²', value: f.surface, note: 'HWL における面積' },
      { label: '洪水調節容量', unit: 'm³', value: f.volume, note: '水位容量曲線による HWL における容量' },
    ] },
    ...totalGroups(f),
  ]
  return (
    <FormPage no="4" title="第４条 雨水排水計画その１による調整池計画諸元">
      <Table>
        <Row><Cell w={70} size={7.5}>調整池名称</Cell><Cell size={7.5}>{x.pondName}</Cell><Cell w={60} size={7.5}>放流河川名</Cell><Cell size={7.5}>{x.river}</Cell></Row>
        <ItemTable groups={groups} />
      </Table>
      <Notes items={[
        '直接流出域が開発により地形、土地利用の改変を伴う場合は、様式－５の雨水排水計画その2 で調整池計画を策定する。',
        '掘込み式調整池で溢水しても破堤の恐れのない場合は洪水吐きは不要となる。',
        '調整池構造諸元の概要を様式－５(2)を用いて作成する。',
      ]} />
    </FormPage>
  )
}

// 様式-5(2) の構造概要図。座標は様式の図に合わせた 1286 × 909 の枠で示す
function Drawing({ d }: { d: ChibaForms['drawing'] }) {
  const font = { fontFamily: 'NotoSansJP', fontSize: 14 }
  const T = ({ x, y, children, anchor = 'start', size }: { x: number; y: number; children: string; anchor?: 'start' | 'middle' | 'end'; size?: number }) => (
    <SvgText x={x} y={y} textAnchor={anchor} style={size ? { ...font, fontSize: size } : font}>{children}</SvgText>
  )
  const Box = ({ x, y, w, v, h = 28 }: { x: number; y: number; w: number; v: string; h?: number }) => (
    <>
      <Rect x={x} y={y} width={w} height={h} fill="#fff" stroke="#000" strokeWidth={1} />
      <T x={x + w / 2} y={y + h / 2 + 5} anchor="middle">{v || ' '}</T>
    </>
  )
  const L = ({ p, w = 1, dash }: { p: [number, number, number, number]; w?: number; dash?: string }) => (
    <Line x1={p[0]} y1={p[1]} x2={p[2]} y2={p[3]} stroke="#000" strokeWidth={w} {...(dash ? { strokeDasharray: dash } : {})} />
  )
  // 両端に矢印を付けた寸法線（水平または鉛直）
  const Dim = ({ p }: { p: [number, number, number, number] }) => {
    const [x1, y1, x2, y2] = p, v = x1 === x2, a = 8, b = 4
    const head = (x: number, y: number, dir: 1 | -1) => (v ? `${x - b},${y + dir * a} ${x},${y} ${x + b},${y + dir * a}` : `${x + dir * a},${y - b} ${x},${y} ${x + dir * a},${y + b}`)
    return (
      <>
        <L p={p} />
        <Polyline points={head(x1, y1, 1)} fill="none" stroke="#000" strokeWidth={1} />
        <Polyline points={head(x2, y2, -1)} fill="none" stroke="#000" strokeWidth={1} />
      </>
    )
  }
  return (
    <Page size="A4" orientation="landscape" style={{ fontFamily: 'NotoSansJP' }}>
      <Svg width={841} height={594} viewBox="0 0 1286 909">
        <T x={109} y={103} size={16}>様式－5(2)</T>
        <T x={346} y={149} anchor="middle" size={15}>調整池堤体と貯留部諸元</T>
        <T x={1082} y={149} anchor="middle" size={15}>洪水吐き</T>
        <T x={1088} y={188} anchor="middle">（越流堤型）</T>
        {/* 堤体 */}
        <Polyline points="472,494 358,279 309,279 195,522 472,522" fill="none" stroke="#000" strokeWidth={2} />
        <L p={[472, 357, 472, 522]} dash="2,3" /><L p={[530, 357, 530, 494]} dash="2,3" w={1.5} />
        <L p={[504, 353, 504, 522]} dash="10,3,2,3" />
        <L p={[122, 278, 300, 278]} /><L p={[383, 278, 737, 278]} /><L p={[380, 316, 832, 316]} /><L p={[400, 357, 858, 357]} />
        <L p={[309, 232, 309, 270]} /><L p={[358, 232, 358, 270]} /><Dim p={[309, 237, 358, 237]} />
        <Dim p={[150, 278, 150, 618]} /><L p={[139, 619, 552, 619]} />
        {/* 放流管・池底 */}
        <Polyline points="185,549 530,549 530,533 841,533" fill="none" stroke="#000" strokeWidth={2} />
        <Polyline points="523,549 539,581 826,581" fill="none" stroke="#000" strokeWidth={2} />
        <L p={[523, 495, 542, 495]} w={2} /><Dim p={[542, 495, 542, 532]} /><L p={[576, 495, 545, 515]} />
        <Dim p={[504, 398, 530, 398]} /><Dim p={[825, 357, 825, 532]} /><Dim p={[648, 279, 648, 315]} />

        <T x={352} y={227} anchor="end">天端幅＝</T><Box x={365} y={209} w={120} v={d.crestWidth} />
        <T x={486} y={268} anchor="end">天端高＝TP.</T><Box x={491} y={246} w={96} v={d.crest} />
        <T x={533} y={305} anchor="end">HHWL＝TP</T><Box x={538} y={285} w={96} v={d.hhwl} />
        <T x={734} y={305} anchor="end">余裕高 e＝</T><Box x={739} y={286} w={92} v={d.freeboard} />
        <T x={568} y={347} anchor="end">HWL＝TP</T><Box x={573} y={325} w={96} v={d.hwl} />
        <T x={144} y={427} anchor="end">堤体高</T><Box x={163} y={407} w={113} v={d.damHeight} />
        <T x={512} y={389} anchor="middle">R</T><T x={545} y={389}>洪水吐き（立坑型）</T>
        <T x={539} y={427}>円形立坑の半径 R＝</T><Box x={680} y={408} w={96} v={d.radius} />
        <T x={568} y={487}>オリフィス</T><Box x={645} y={466} w={160} v={d.orifice} />
        <T x={516} y={527} anchor="end">D</T>
        <T x={561} y={526}>オリフィス敷高 TP</T><Box x={694} y={501} w={104} v={d.orificeSill} />
        <T x={561} y={550}>設計堆砂高</T>
        <T x={329} y={567} anchor="end">放流管　Φ＝</T><Box x={337} y={551} w={100} v={d.pipe} />
        <T x={764} y={567} anchor="end">調整池底高 TP</T><Box x={771} y={545} w={96} v={d.bed} />
        <T x={341} y={606} anchor="end">基礎地盤高</T><Box x={349} y={585} w={104} v={d.foundation} />
        <T x={836} y={407}>洪水調節水深</T><T x={874} y={430} anchor="end">h＝</T><Box x={880} y={411} w={94} v={d.depth} />
        {/* 洪水吐き（越流堤型） */}
        <Polyline points="970,278 1018,278 1018,356 1127,356 1127,278 1168,278" fill="none" stroke="#000" strokeWidth={2} />
        <L p={[1018, 313, 1127, 313]} /><L p={[1018, 232, 1018, 270]} /><L p={[1127, 232, 1127, 270]} /><Dim p={[1018, 237, 1127, 237]} />
        <T x={1066} y={226} anchor="end">越流幅 L＝</T><Box x={1070} y={203} w={96} v={d.weirWidth} />
        <T x={931} y={307} anchor="end">余裕高 e＝</T><Box x={936} y={287} w={76} v={d.freeboard} />
        <T x={931} y={347} anchor="end">越流水深 H＝</T><Box x={936} y={326} w={76} v={d.weirHead} />
        <T x={1070} y={307} anchor="middle">HHWL</T><T x={1070} y={347} anchor="middle">HWL</T>
        {/* オリフィス */}
        <T x={1074} y={446} anchor="middle">オリフィス</T>
        <Rect x={1059} y={494} width={32} height={35} fill="none" stroke="#000" strokeWidth={2} />
        <L p={[1059, 466, 1059, 488]} /><L p={[1091, 466, 1091, 488]} /><Dim p={[1059, 474, 1091, 474]} /><Dim p={[1026, 494, 1026, 529]} />
        <T x={1066} y={465} anchor="middle">B＝</T><Box x={1098} y={452} w={90} v={d.orificeB} />
        <T x={990} y={506} anchor="end">D＝</T><Box x={932} y={512} w={86} v={d.orificeD} />
        <T x={792} y={687}>注）洪水吐きは越流堤型と立坑型のいずれか採用する</T><T x={821} y={707}>形式について記載する</T>
      </Svg>
    </Page>
  )
}

type Form6 = NonNullable<ChibaForms['form6']>
const COLUMNS: { key: QuantityKey | 'trough'; label: string; unit: string; digits: number }[] = [
  { key: 'pit', label: '浸透ます', unit: '(個)', digits: 0 }, { key: 'trench', label: '浸透\nトレンチ', unit: '(m)', digits: 0 },
  { key: 'trough', label: 'トラフ＆\nトレンチ', unit: '(m)', digits: 0 }, { key: 'pavement', label: '透水性\n舗装', unit: '(m²)', digits: 0 },
  { key: 'gravel', label: '砕石空隙\n貯留施設', unit: '(m²)', digits: 0 }, { key: 'other', label: 'その他', unit: '', digits: 0 },
]
const num = (v: number | undefined, d: number) =>
  (v ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '－')
const quantity = (v: number | undefined) => (v ? v.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '－')

function Form6Pages({ f }: { f: Form6 }) {
  const cols = COLUMNS.filter((c) => c.key !== 'other' || f.hasOther)
  const rows = [...f.zones, f.total]
  const of = (r: Partial<Record<QuantityKey, number>>, k: QuantityKey | 'trough') => (k === 'trough' ? undefined : r[k])
  const NAME_W = 110
  const table = (heads: [string, number?][], body: (z: ZoneRow) => string[]) => (
    <Table>
      <Row>{heads.map(([h, w], i) => <Cell key={i} w={w} align="center" size={7.5}>{h}</Cell>)}</Row>
      {rows.map((z, i) => <Row key={i}>{body(z).map((c, j) => <Cell key={j} w={heads[j][1]} align="center" size={7.5}>{c}</Cell>)}</Row>)}
    </Table>
  )
  return (
    <>
      <FormPage no="6(1)" title="浸透施設の計画諸元(1)">
        <Text style={s.h}>(1)現地浸透試験結果と飽和透水係数</Text>
        <Text style={s.sub}>①現地浸透試験結果</Text>
        <View style={{ marginLeft: 20 }}>
          <Table w={440}>
            <Row><Cell w={140}>項目　　　　　試験箇所</Cell>{['No.1', 'No.2', 'No.3'].map((t) => <Cell key={t}>{t}</Cell>)}</Row>
            {['浸透試験施設', '湛水水深　h (m)', '比浸透量　K (m²)', '終期浸透量　Q (m³/h)', '飽和透水係数　k0 (m/h)'].map((t, i) => (
              <Row key={t}><Cell w={140}>{t}</Cell>{f.tests.map((r, j) => <Cell key={j}>{r[i]}</Cell>)}</Row>
            ))}
          </Table>
        </View>
        <Text style={s.sub}>②設計に用いる飽和透水係数　k0 ＝ {blank(f.k0)} (m/h)</Text>
        <Text style={s.sub}>③浸透試験装置の構造</Text>
        <Text style={s.line}>浸透試験に用いたボアホール法又は実物試験法の構造図を記載する。また、浸透試験箇所における土質との関係がわかるように土質柱状図を併記する。</Text>
      </FormPage>

      <FormPage no="6(2)" title="浸透施設の計画諸元(2)">
        <Text style={{ marginBottom: 2 }}>(2)単位設計浸透量と単位貯留量</Text>
        <Text style={s.sub}>①単位設計浸透量</Text>
        <Table>
          <Row>
            <Cell w={120} align="center" size={7.5}>浸透施設</Cell>
            {['飽和透水係数\nk0 (m/h)', '比浸透量\nkf (m²)', '基準浸透量\nQf (m³/h)', '影響係数\nC', '安全率\nα'].map((t) => <Cell key={t} align="center" size={7.5}>{t}</Cell>)}
            <Cell w={96} align="center" size={7.5}>単位設計浸透量 Q</Cell>
          </Row>
          {f.facilities.map((r, i) => (
            <Row key={i}>
              <Cell w={120} size={7.5}>{r.label}</Cell>
              {[r.k0, r.kf, r.qf, r.c, r.alpha].map((v, j) => <Cell key={j} align="center" size={7.5}>{v}</Cell>)}
              <Cell w={96} align="center" size={7.5}>{r.q} ({r.unit})</Cell>
            </Row>
          ))}
        </Table>
        <Notes label="注）" items={['Qf=k0・kf　Q=Qf・C・α　影響係数は目詰まりによる影響係数は 0.9、地下水位の影響係数は 0.9（浸透施設の底面から 1m 以内に地下水位が存在する場合）とする。']} />
        <Text style={s.sub}>②単位貯留量（砕石空隙貯留浸透施設を導入する場合に記入）</Text>
        <Table>
          <Row>{['浸透施設', '設計水頭 (m)', '単位貯留量', '備　考'].map((t) => <Cell key={t} align="center" size={7.5}>{t}</Cell>)}</Row>
          <Row>
            <Cell size={7.5}>砕石空隙貯留浸透施設</Cell><Cell align="center" size={7.5}>{f.gravelHead}</Cell>
            <Cell align="center" size={7.5}>{f.gravelUnit} (m³/m²)</Cell><Cell align="center" size={7.5}>砕石空隙率 40％、÷1.2</Cell>
          </Row>
        </Table>
        <Text style={s.h}>(3)浸透施設導入数量と浸透処理面積</Text>
        <Text style={s.sub}>①浸透施設導入数量</Text>
        {table(
          [['土地利用', NAME_W], ['面積\n\n(ha)'], ['浸透処理\n面積\n(ha)'], ...cols.map((c): [string] => [`${c.label}\n${c.unit}`])],
          (z) => [z.name, num(z.areaHa, 2), num(z.treatedHa, 3), ...cols.map((c) => quantity(of(z.quantity, c.key)))],
        )}
        <Text style={[s.sub, { marginTop: 10 }]}>②浸透処理面積率 ＝ 浸透処理面積の計 / 開発地区面積</Text>
        <Text style={s.line}>＝ {f.treatedRate}</Text>
      </FormPage>

      <FormPage no="6(3)" title="浸透施設の計画諸元(3)">
        <Text style={{ marginBottom: 2 }}>(4)設計浸透量と貯留量</Text>
        <Text style={s.sub}>①設計浸透量 (m³/h)</Text>
        {table(
          [['土地利用', NAME_W], ...cols.map((c): [string] => [c.key === 'gravel' ? '空隙貯留' : c.label]), ['計']],
          (z) => [z.name, ...cols.map((c) => num(of(z.design, c.key), 1)), num(Object.values(z.design).reduce((a, v) => a + v, 0), 1)],
        )}
        <Notes label="注）" items={['設計浸透量＝単位設計浸透量×土地利用別導入数量']} />
        <Text style={s.sub}>②設計貯留量 (m³)</Text>
        {table([['土地利用', NAME_W], ['空隙貯留施設'], ['計']], (z) => [z.name, num(Math.floor(z.storageM3 + 1e-6), 0), num(Math.floor(z.storageM3 + 1e-6), 0)])}
        <Notes label="注）" items={['設計貯留量＝単位設計貯留量×土地利用別導入数量']} />
        <Text style={s.h}>(5)設計浸透強度</Text>
        <Text style={s.line}>設計浸透強度(mm/h) ＝ 設計浸透量(m³/h) / （ 浸透処理面積(ha) × 10 ）</Text>
        <Text style={s.line}>＝ {f.intensity}</Text>
        <Notes items={[
          '浸透試験のデータ及び浸透試験箇所の位置図、浸透試験箇所の土質柱状図及び必要に応じ浸透可能区域図を別途添付する。',
          '導入する浸透施設の構造概念図と構造の基本寸法と設計水頭を記載した資料を添付する。',
          '砕石空隙貯留施設としてプラスチック製貯留浸透ブロックを使用する場合は、空隙率に関する説明資料を添付する。',
        ]} />
      </FormPage>
    </>
  )
}

function Form7({ x, f }: { x: ChibaFormsInput; f: NonNullable<ChibaForms['form7']> }) {
  const groups: GroupDef[] = [
    { group: '土地利用', items: [
      { label: '集水区域', unit: '－', value: x.onsiteSource, note: '建物の屋根、駐車場等土地利用の種別を記入' },
      { label: '貯留場所', unit: '－', value: x.onsitePlace, note: '駐車場、広場、校庭等土地利用の種別を記入' },
    ] },
    { items: [
      { label: '貯留部の構造形式', unit: '－', value: ONSITE_TYPE_LABELS[x.onsiteType], note: '小堤、小掘込、地下貯留（空隙貯留）等' },
      { label: '集水面積', unit: 'ha', value: f.area },
      { label: '計画年超過確率', unit: '年', value: f.years, note: '超過確率 1/50～1/10 の範囲で設定する' },
      { label: '降雨強度式（分割地区名）', unit: '－', value: f.formula, wide: true },
      { label: '計画降雨波形', unit: '－', value: '後方集中型', note: '後方集中型' },
      { label: '流出率　f', unit: '－', value: f.f, note: '不浸透域 f=1.0、浸透域 f=0.6' },
      { label: '洪水到達時間　tc', unit: '分', value: f.tc },
      { label: '貯留可能面積', unit: 'm²', value: f.storageArea }, { label: '貯留限界水深', unit: 'm', value: f.maxDepth },
      { label: '貯留可能容量', unit: 'm³', value: f.capacity, note: '＝貯留可能面積×貯留限界水深' },
    ] },
    { group: '許　容\n放流量', items: [
      { label: '許容放流比流量 qc', unit: 'm³/s/ha', value: f.qc, note: '河川・水路の流下能力から算定する' }, { label: '放流量 Qc', unit: 'm³/s', value: f.allowable },
    ] },
    { group: '浸透施設', items: [
      { label: '浸透処理面積', unit: 'ha', value: f.treated, note: '浸透施設への集水面積' }, { label: '浸透処理面積率', unit: '％', value: f.treatedRate, note: '＝浸透処理面積/集水面積' },
      { label: '設計浸透強度', unit: 'mm/h', value: f.intensity, note: '＝設計浸透量/浸透処理面積' }, { label: '貯留量', unit: 'm³', value: f.gravelStorage, note: '砕石空隙貯留浸透施設の空隙貯留量' },
    ] },
    { items: [
      { label: '設計貯留量　V', unit: 'm³', value: f.storage, note: '浸透施設の効果を反映した容量' }, { label: '貯留水深　d', unit: 'm', value: f.depth, note: '地表上貯留の場合は限界水深を考慮する' },
    ] },
    { group: '放流施設', items: [
      { label: 'オリフィスの形状寸法', unit: 'm', value: f.orifice, note: ORIFICE_NOTE }, { label: 'オリフィス敷高', unit: 'TP.m', value: f.orificeSill, note: ORIFICE_NOTE2 },
    ] },
    { group: '洪水吐き', items: [
      { label: '降雨強度 r', unit: 'mm/h', value: f.spillR, note: `年超過確率 1/100 降雨強度式（分割地区名）\n${f.spillFormula}` },
      { label: '設計流量 Q', unit: 'm³/s', value: f.spillQ, note: 'Q＝(f・r－Fr)・A/360' },
      { label: '形状寸法', unit: 'm', value: f.spillSize, note: 'H=10cm を標準として越流幅を設定する　越流堤型 L=Q/(1.8・H^(3/2))' },
      { label: '洪水吐き天端高', unit: 'TP.m', value: f.spillSill, note: 'H：越流水深(m)、L：越流堤の延長(m)' },
    ] },
  ]
  return (
    <FormPage no="7" title="オンサイト貯留施設の計画">
      <Table>
        <Row><Cell w={70} size={7.5}>貯留施設名称</Cell><Cell size={7.5}>{x.onsiteName}</Cell><Cell w={60} size={7.5}>放流先水路</Cell><Cell size={7.5}>{x.onsiteChannel}</Cell></Row>
        <ItemTable groups={groups} size={8} />
      </Table>
      <Notes items={[
        '小掘込み又は地下貯留構造の場合、洪水吐きは不要となる。', '浸透施設を併用する場合は、様式－６も作成するものとする。', 'オンサイト貯留施設の概要図を添付する。',
      ]} />
    </FormPage>
  )
}

function Form8({ x }: { x: ChibaFormsInput }) {
  return (
    <FormPage no="8" title="維持管理計画の概要">
      <Text style={s.h}>１．管理者</Text>
      <Text style={s.line}>（調整池、オンサイト貯留施設、浸透施設の種別及び設置場所ごとに管理者予定者を記載する）</Text>
      <View style={{ minHeight: 250, marginLeft: 24 }}><Lines text={x.managers} /></View>
      <Text style={s.h}>２．維持管理のための方策</Text>
      <Text style={s.line}>（管理予定者との管理協定、管理要領案及び機能の周知を図る方法等について記載する）</Text>
      <View style={{ marginLeft: 24 }}><Lines text={x.maintenance} /></View>
    </FormPage>
  )
}

export function ChibaFormsPDF({ projectName, input, forms }: { projectName: string; input: ChibaFormsInput; forms: ChibaForms }) {
  return (
    <Document title={`雨水排水計画 様式　${projectName}`}>
      <Form1 x={input} name={projectName} f={forms.form1} />
      <Form2 x={input} f={forms.form2} plan1={forms.plan1 !== null} />
      {forms.form3 && <Form3 f={forms.form3} />}
      {forms.plan1 ? <Form4 x={input} f={forms.form5} rate={forms.plan1.rate} /> : <Form5 x={input} f={forms.form5} />}
      <Drawing d={forms.drawing} />
      {forms.form6 && <Form6Pages f={forms.form6} />}
      {forms.form7 && <Form7 x={input} f={forms.form7} />}
      <Form8 x={input} />
    </Document>
  )
}
