// 図面の部品（線・多角形・円・文字）と縮尺。画面（SVG）とPDFで同じ図を描くため、描画の方法に依存しない形で持つ
// 長さの単位は pt。PDF を A4 の原寸で印刷したときに、表示の縮尺になる

import { spreadLabels } from '../pdf/chartLayout'
import type { StageLevel } from './levels'

export type Anchor = 'start' | 'middle' | 'end'

export type Shape =
  | { kind: 'path'; points: [number, number][]; closed?: boolean; fill?: string; width: number; dash?: string }
  | { kind: 'circle'; x: number; y: number; r: number; fill?: string; width: number }
  | { kind: 'text'; x: number; y: number; text: string; anchor: Anchor; vertical?: boolean }

export interface Drawing { width: number; height: number; scale: string; shapes: Shape[] }

export const FONT_SIZE = 7
export const SHEET_WIDTH = 470
export const WATER = '#eeeeee', SOIL = '#cccccc', WHITE = '#ffffff'
export const HIDDEN = '3,2', CENTER = '8,2,1.5,2'
const PT_PER_M = 1000 / (25.4 / 72)
const SCALES = [10, 20, 25, 30, 40, 50, 60, 100, 200, 250, 300, 400, 500, 600, 1000, 1200, 1500, 2000, 2500, 3000, 5000, 10000, 20000, 50000]

// 大きさ sizeM (m) を boxPt に収める、最も大きく描ける縮尺（1/n の n）
export function scaleToFit(...pairs: [sizeM: number, boxPt: number][]): number {
  return SCALES.find((n) => pairs.every(([m, pt]) => (m * PT_PER_M) / n <= pt + 1e-9)) ?? SCALES[SCALES.length - 1]
}
export const ptPerM = (n: number) => PT_PER_M / n

export const m2 = (n: number) => n.toFixed(2)

export const textWidth = (s: string) => [...s].reduce((w, c) => w + (/[!-~ ]/.test(c) ? 0.56 : 1) * FONT_SIZE, 0)

export class Sheet {
  readonly shapes: Shape[] = []
  readonly width: number
  readonly height: number
  constructor(width: number, height: number) { this.width = width; this.height = height }

  line(x1: number, y1: number, x2: number, y2: number, width = 0.5, dash?: string) {
    this.path([[x1, y1], [x2, y2]], { width, dash })
  }
  path(points: [number, number][], o: { closed?: boolean; fill?: string; width?: number; dash?: string } = {}) {
    this.shapes.push({ kind: 'path', points, closed: o.closed, fill: o.fill, width: o.width ?? 0.5, dash: o.dash })
  }
  rect(x: number, y: number, w: number, h: number, o: { fill?: string; width?: number; dash?: string } = {}) {
    this.path([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { ...o, closed: true })
  }
  circle(x: number, y: number, r: number, o: { fill?: string; width?: number } = {}) {
    this.shapes.push({ kind: 'circle', x, y, r, fill: o.fill, width: o.width ?? 0.5 })
  }
  // y は文字の中央。線と重なる所は onWhite で背景を白く抜く
  text(x: number, y: number, text: string, anchor: Anchor = 'start', o: { onWhite?: boolean; vertical?: boolean } = {}) {
    if (o.onWhite) {
      const w = textWidth(text) + 2
      const left = anchor === 'start' ? x - 1 : anchor === 'end' ? x - w + 1 : x - w / 2
      this.rect(left, y - 4.5, w, 9, { fill: WHITE, width: 0 })
    }
    this.shapes.push(o.vertical
      ? { kind: 'text', x: x + 2.5, y, text, anchor, vertical: true }
      : { kind: 'text', x, y: y + 2.5, text, anchor })
  }
  private tick(x: number, y: number) { this.line(x - 2, y + 2, x + 2, y - 2, 0.7) }

  // 水平の寸法線。from は引出線の起点の高さ
  dimH(x1: number, x2: number, y: number, label: string, from: number) {
    const past = Math.sign(y - from) * 2
    for (const x of [x1, x2]) { this.line(x, from + past, x, y + past, 0.3); this.tick(x, y) }
    this.line(x1, y, x2, y, 0.4)
    this.text((x1 + x2) / 2, y - 6, label, 'middle')
  }
  // 鉛直の寸法線
  dimV(y1: number, y2: number, x: number, label: string, from: number) {
    const past = Math.sign(x - from) * 2
    for (const y of [y1, y2]) { this.line(from + past, y, x + past, y, 0.3); this.tick(x, y) }
    this.line(x, y1, x, y2, 0.4)
    // 文字が寸法線より長いときは、下にはみ出させて書く
    if (Math.abs(y2 - y1) < textWidth(label)) this.text(x, Math.max(y1, y2) + 5, label, 'end', { vertical: true })
    else this.text(x - 6, (y1 + y2) / 2, label, 'middle', { vertical: true })
  }
  // 引出線付きのラベルを縦に並べる。間隔が詰まるときは上下にずらす
  leaders(x: number, side: 'left' | 'right', items: { y: number; label: string }[]) {
    const dir = side === 'right' ? 1 : -1, gap = 10
    const ys = spreadLabels(items.map((i) => i.y), gap, this.height - 6)
    const top = Math.min(...ys)
    items.forEach(({ y, label }, i) => {
      const at = ys[i] + Math.max(0, 6 - top)
      this.line(x, y, x + 6 * dir, y, 0.4)
      this.line(x + 6 * dir, y, x + 16 * dir, at, 0.4)
      this.text(x + 18 * dir, at, label, side === 'right' ? 'start' : 'end')
    })
  }
  levels(x: number, side: 'left' | 'right', levels: StageLevel[], yOf: (depthM: number) => number) {
    this.leaders(x, side, [...levels, { depthM: 0, label: '池底 0.00 m' }].map((l) => ({ y: yOf(l.depthM), label: l.label })))
  }
  done(scale: string): Drawing { return { width: this.width, height: this.height, scale, shapes: this.shapes } }
}
