import { calcPoolArea } from '../calc/structure'
import { poolErrors, stageRows } from '../calc/stages'
import type { StructureInput } from '../types'
import type { DischargeWorks } from './works'
import type { StageLevel } from './levels'
import { CENTER, HIDDEN, m2, ptPerM, scaleToFit, Sheet, SHEET_WIDTH, SOIL, WATER, type Drawing } from './sheet'

// 池の平面図・横断図・縦断図。形は容量計算と同じ（法面は両側面だけ、上下流の端は鉛直）

const LEFT = 62, RIGHT = 118                  // 左は寸法線、右は水位のラベル
const BOX = SHEET_WIDTH - LEFT - RIGHT

// 不整形な池は平面形が分からないため、模式断面図だけを描く
export interface PondDrawings { plan: Drawing | null; cross: Drawing; long: Drawing | null; irregular: boolean; notes: string[] }

const BOX_NOTES = [
  '高さは池底を 0.00 m とした値である。形状は容量計算と同じく、法面を両側面だけに設け、上下流の端を鉛直とした。',
  '放流施設と余水吐の位置は計算で定めていないため、仮に下流側の端に描いている。',
]
const IRREGULAR_NOTES = [
  '高さは池底を 0.00 m とした値である。',
  '不整形な池のため、各高さの幅を水面積の平方根（同じ面積の正方形の一辺）とした模式図である。実際の断面の形ではない。',
  '平面図と実際の断面図は、造成計画の図面による。',
]

export const pondFigures = (p: PondDrawings) => [
  { title: '平面図', drawing: p.plan },
  { title: p.irregular ? '模式断面図' : '横断図（A－A）', drawing: p.cross },
  { title: '縦断図（B－B）', drawing: p.long },
].flatMap(({ title, drawing }) => (drawing ? [{ title, drawing }] : []))

function geometry(s: StructureInput) {
  const n = s.shape === 'rectangular' ? 0 : s.slopeRatio
  const totalM = s.waterDepthM + s.freeboardM
  const widthAt = (depthM: number) => s.bottomWidthM + 2 * n * depthM
  return { n, totalM, widthAt, topM: widthAt(totalM) }
}

export function pondDrawings(s: StructureInput, levels: StageLevel[], bedM: number, works: DischargeWorks): PondDrawings | null {
  if (!(s.waterDepthM > 0 && s.freeboardM >= 0)) return null
  if (s.shape === 'irregular') {
    return poolErrors(s).length > 0 ? null
      : { plan: null, cross: irregularSection(s, levels, bedM), long: null, irregular: true, notes: IRREGULAR_NOTES }
  }
  if (!(s.bottomWidthM > 0 && s.poolLengthM > 0)) return null
  return { plan: planDrawing(s, works), cross: crossDrawing(s, levels, bedM), long: longDrawing(s, levels, bedM), irregular: false, notes: BOX_NOTES }
}

function planDrawing(s: StructureInput, works: DischargeWorks): Drawing {
  const { n, topM, widthAt } = geometry(s)
  const scale = scaleToFit([s.poolLengthM, BOX], [topM, 190])
  const k = ptPerM(scale), L = s.poolLengthM * k, T = topM * k
  const mT = 30, sheet = new Sheet(SHEET_WIDTH, mT + Math.max(T + 18, 86))
  const x0 = LEFT + (BOX - L) / 2, x1 = x0 + L, y0 = mT, y1 = y0 + T, cy = (y0 + y1) / 2
  const halfB = (s.bottomWidthM * k) / 2, halfW = (widthAt(s.waterDepthM) * k) / 2

  sheet.rect(x0, cy - halfW, L, 2 * halfW, { fill: WATER, width: 0 })
  if (n > 0) {
    // 法面の記号（長短の線を交互に、法肩から法尻へ）
    const slope = T / 2 - halfB, count = Math.min(60, Math.max(4, Math.floor(L / 6)))
    for (let i = 1; i < count; i++) {
      const x = x0 + (L * i) / count, len = slope * (i % 2 ? 0.45 : 0.9)
      sheet.line(x, y0, x, y0 + len, 0.25)
      sheet.line(x, y1, x, y1 - len, 0.25)
    }
    for (const dir of [-1, 1]) {
      sheet.line(x0, cy + dir * halfB, x1, cy + dir * halfB, 0.8)
      sheet.line(x0, cy + dir * halfW, x1, cy + dir * halfW, 0.5, HIDDEN)
    }
  }
  sheet.rect(x0, y0, L, T, { width: 1.2 })

  // ますの外寸（小さすぎて見えないときは 6 pt で描く）
  const outer = (m: number) => Math.max(6, (m + 2 * works.wallM) * k)
  const box = { l: outer(works.chamberLengthM), w: Math.min(T, outer(works.chamberWidthM)) }

  // 切断位置
  const xa = x0 + L * 0.3
  sheet.line(xa, y0 - 6, xa, y1 + 6, 0.4, CENTER)
  sheet.text(xa, y0 - 10, 'A', 'middle')
  sheet.text(xa, y1 + 11, 'A', 'middle')
  sheet.line(x0 - 6, cy, x1 + 6, cy, 0.4, CENTER)
  sheet.text(x0 - 9, cy, 'B', 'end')
  sheet.text(x1 + 9, cy + box.w / 2 + 7, 'B', 'middle')

  // 放流施設と余水吐（位置は設計条件にないため仮）
  const items: { y: number; label: string }[] = []
  if (works.openings.length > 0 || works.weir || works.spillway?.shaft) {
    sheet.rect(x1, cy - box.w / 2, box.l, box.w, { fill: '#ffffff', width: 0.9 })
    if (works.outlet) {
      const half = Math.max(1, (works.outlet.diameterM * k) / 2)
      for (const dir of [-1, 1]) sheet.line(x1 + box.l, cy + dir * half, x1 + box.l + 14, cy + dir * half, 0.7)
    }
    items.push({ y: cy, label: works.spillway?.shaft ? '放流施設・余水吐' : '放流施設' })
  }
  const spill = works.spillway && !works.spillway.shaft ? works.spillway.widthM * k : 0
  const room = T / 2 - box.w / 2
  if (spill > 0) {
    const y = spill < room ? y0 + (room - spill) / 2 : y0
    const h = Math.min(spill, T)
    for (const e of [y, y + h]) sheet.line(x1 - 3, e, x1 + 20, e, 0.8)
    items.push({ y: spill < room ? y + h / 2 : y0 + 4, label: `余水吐 B = ${m2(works.spillway!.widthM)} m` })
  }
  if (items.length > 0) sheet.leaders(Math.max(x1 + 22, x1 + box.l + (works.outlet ? 16 : 2)), 'right', items)

  sheet.text(x0 + L * 0.62, cy - Math.min(halfB / 2, 14), '池底 0.00', 'middle', { onWhite: true })
  sheet.dimH(x0, x1, y0 - 16, `L = ${m2(s.poolLengthM)} m`, y0)
  if (n > 0) {
    sheet.dimV(cy - halfB, cy + halfB, x0 - 24, `B = ${m2(s.bottomWidthM)}`, x0)
    sheet.dimV(y0, y1, x0 - 42, `T' = ${m2(topM)}`, x0)
  } else {
    sheet.dimV(y0, y1, x0 - 24, `B = ${m2(s.bottomWidthM)}`, x0)
  }
  return sheet.done(`S = 1/${scale}`)
}

// 深さと余裕高の寸法。薄いときも文字が重ならないよう引出線で示す
function depthDims(sheet: Sheet, x: number, s: StructureInput, y: (d: number) => number) {
  sheet.leaders(x, 'left', [
    { y: (y(geometry(s).totalM) + y(s.waterDepthM)) / 2, label: `余裕高 ${m2(s.freeboardM)}` },
    { y: (y(s.waterDepthM) + y(0)) / 2, label: `水深 ${m2(s.waterDepthM)}` },
  ])
}

function crossDrawing(s: StructureInput, levels: StageLevel[], bedM: number): Drawing {
  const { n, totalM, widthAt, topM } = geometry(s)
  const highest = Math.max(totalM, ...levels.map((l) => l.depthM))
  const scale = scaleToFit([topM, BOX - 40], [highest, 110])
  const k = ptPerM(scale), body = Math.max(highest * k, 44)
  const mT = 24, sheet = new Sheet(SHEET_WIDTH, body + mT + 24)
  const cx = LEFT + BOX / 2, yb = mT + highest * k
  const y = (d: number) => yb - d * k
  const x = (d: number, dir: number) => cx + (dir * widthAt(d) * k) / 2
  const band = (d: number, fill: string) =>
    sheet.path([[x(0, -1), y(0)], [x(0, 1), y(0)], [x(d, 1), y(d)], [x(d, -1), y(d)]], { closed: true, fill, width: 0 })
  band(s.waterDepthM, WATER)
  if (bedM > 0) { band(Math.min(bedM, totalM), SOIL); sheet.line(x(bedM, -1), y(bedM), x(bedM, 1), y(bedM), 0.4) }
  sheet.line(x(s.waterDepthM, -1), y(s.waterDepthM), x(s.waterDepthM, 1), y(s.waterDepthM), 0.6, HIDDEN)
  const xl = x(totalM, -1), xr = x(totalM, 1)
  sheet.path([[xl - 18, y(totalM)], [xl, y(totalM)], [x(0, -1), y(0)], [x(0, 1), y(0)], [xr, y(totalM)], [xr + 18, y(totalM)]], { width: 1.2 })
  if (n > 0) sheet.text(x(totalM / 2, -1) + 5 * n + 6, y(totalM / 2), `1:${n}`, 'start', { onWhite: true })
  sheet.dimH(xl, xr, y(totalM) - 9, `${n > 0 ? "T'" : 'B'} = ${m2(topM)} m`, y(totalM))
  if (n > 0) sheet.dimH(x(0, -1), x(0, 1), yb + 18, `B = ${m2(s.bottomWidthM)} m`, yb)
  sheet.levels(xr + 20, 'right', levels, y)
  depthDims(sheet, xl - 20, s, y)
  return sheet.done(`S = 1/${scale}`)
}

function longDrawing(s: StructureInput, levels: StageLevel[], bedM: number): Drawing {
  const { totalM } = geometry(s)
  const highest = Math.max(totalM, ...levels.map((l) => l.depthM))
  const sh = scaleToFit([s.poolLengthM, BOX - 40]), sv = scaleToFit([highest, 100])
  const kh = ptPerM(sh), kv = ptPerM(sv), L = s.poolLengthM * kh, body = Math.max(highest * kv, 44)
  const mT = 24, sheet = new Sheet(SHEET_WIDTH, body + mT + 10)
  const x0 = LEFT + (BOX - L) / 2, x1 = x0 + L, yb = mT + highest * kv
  const y = (d: number) => yb - d * kv
  sheet.rect(x0, y(s.waterDepthM), L, s.waterDepthM * kv, { fill: WATER, width: 0 })
  if (bedM > 0) sheet.rect(x0, y(Math.min(bedM, totalM)), L, Math.min(bedM, totalM) * kv, { fill: SOIL, width: 0.4 })
  sheet.line(x0, y(s.waterDepthM), x1, y(s.waterDepthM), 0.6, HIDDEN)
  sheet.path([[x0 - 18, y(totalM)], [x0, y(totalM)], [x0, yb], [x1, yb], [x1, y(totalM)], [x1 + 18, y(totalM)]], { width: 1.2 })
  sheet.dimH(x0, x1, y(totalM) - 9, `L = ${m2(s.poolLengthM)} m`, y(totalM))
  sheet.levels(x1 + 20, 'right', levels, y)
  depthDims(sheet, x0 - 20, s, y)
  return sheet.done(sh === sv ? `S = 1/${sh}` : `横 S = 1/${sh}　縦 S = 1/${sv}`)
}

function irregularSection(s: StructureInput, levels: StageLevel[], bedM: number): Drawing {
  const { totalM } = geometry(s)
  // 折れ点と主な水位で区切り、小段（同じ高さで面積が2つある所）は両方の幅を残す
  const stages = stageRows(s)
  const widthAt = (d: number) => Math.sqrt(calcPoolArea({ ...s, waterDepthM: d }))
  const profile = (to: number): [depthM: number, widthM: number][] => {
    const inner = stages.filter((r) => r.depthM < to - 1e-9)
    // 面積を直線で補間するため、平方根の幅は曲線になる。区間を分けて近似する
    const pts = inner.flatMap((r, i): [number, number][] => {
      const end = Math.min(to, inner[i + 1]?.depthM ?? to)
      const mids = end - r.depthM < 1e-9 ? [] : [0.25, 0.5, 0.75].map((t) => r.depthM + (end - r.depthM) * t)
      return [[r.depthM, Math.sqrt(r.areaM2)], ...mids.map((d): [number, number] => [d, widthAt(d)])]
    })
    return [...pts, [to, widthAt(to)]]
  }
  const highest = Math.max(totalM, ...levels.map((l) => l.depthM))
  const sh = scaleToFit([widthAt(totalM), BOX - 40]), sv = scaleToFit([highest, 130])
  const kh = ptPerM(sh), kv = ptPerM(sv), body = Math.max(highest * kv, 44)
  const mT = 24, sheet = new Sheet(SHEET_WIDTH, body + mT + 24)
  const cx = LEFT + BOX / 2, yb = mT + highest * kv
  const y = (d: number) => yb - d * kv
  const half = (w: number) => (w * kh) / 2
  const outline = (to: number): [number, number][] => {
    const p = profile(to)
    return [
      ...[...p].reverse().map(([d, w]): [number, number] => [cx - half(w), y(d)]),
      ...p.map(([d, w]): [number, number] => [cx + half(w), y(d)]),
    ]
  }
  const across = (d: number, width: number, dash?: string) => sheet.line(cx - half(widthAt(d)), y(d), cx + half(widthAt(d)), y(d), width, dash)
  sheet.path(outline(s.waterDepthM), { closed: true, fill: WATER, width: 0 })
  if (bedM > 0) { sheet.path(outline(Math.min(bedM, totalM)), { closed: true, fill: SOIL, width: 0 }); across(Math.min(bedM, totalM), 0.4) }
  across(s.waterDepthM, 0.6, HIDDEN)
  const line = outline(totalM), xl = line[0][0], xr = line[line.length - 1][0]
  sheet.path([[xl - 18, y(totalM)], ...line, [xr + 18, y(totalM)]], { width: 1.2 })
  const area = (d: number) => `${Math.round(calcPoolArea({ ...s, waterDepthM: d })).toLocaleString()} m²`
  sheet.text(cx, y(totalM) - 7, `天端の水面積 ${area(totalM)}`, 'middle')
  sheet.text(cx, yb + 10, `池底の水面積 ${area(0)}`, 'middle')
  sheet.levels(xr + 20, 'right', levels, y)
  depthDims(sheet, xl - 20, s, y)
  return sheet.done(sh === sv ? `S = 1/${sh}` : `横 S = 1/${sh}　縦 S = 1/${sv}`)
}
