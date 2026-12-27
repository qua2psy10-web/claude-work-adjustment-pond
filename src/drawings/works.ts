import type { ExactResult } from '../calc/general'
import { orificeSize, type PondOrifice } from '../calc/orifice'
import { AIR_PIPE_MM, type OutletResult } from '../calc/outlet'
import type { SpillwayResult } from '../calc/spillway'
import type { DischargeInput, StructureInput } from '../types'
import type { StageLevel } from './levels'
import { CENTER, HIDDEN, m2, ptPerM, scaleToFit, Sheet, SHEET_WIDTH, SOIL, WATER, WHITE, type Drawing } from './sheet'

// 放流施設の構造図。寸法・敷高は計算結果による。計算で決めていないもの（壁厚・ます・管底高・配置）は仮の値で描き、注記する

const WALL_M = 0.3

export interface Opening { name: string; circle: boolean; widthM: number; heightM: number; count: number; sillM: number }

export interface DischargeWorks {
  openings: Opening[]
  sillAssumed: boolean                              // 敷高が計算条件にないため池底に置いた
  weir: { lengthM: number; crestM: number } | null  // 簡便な計算での越流堰
  outlet: { diameterM: number; slopeInv: number } | null
  spillway: { widthM: number; headM: number; shaft: boolean } | null
  noControl: boolean                                // 洪水調節が不要
  chamberM: number                                  // ますの内寸（仮）
}

export function dischargeWorks(p: {
  structure: StructureInput; discharge: DischargeInput; exact: ExactResult | null; plan1Orifice?: PondOrifice | null
  outlet: OutletResult | null; spillway: SpillwayResult | null; spillwayWidthM: number; shaft: boolean
}): DischargeWorks {
  const { exact, discharge: d, outlet, spillway } = p
  const designed = exact?.orifices ?? (p.plan1Orifice ? [p.plan1Orifice] : null)     // 計算で敷高まで決めたオリフィス
  const hasOrifice = !designed && d.type !== 'weir' && d.orificeDiameterM > 0, hasWeir = !designed && d.type !== 'orifice' && d.weirLengthM > 0
  const openings: Opening[] = designed
    ? designed.filter((o) => o.widthM > 0).map((o) => ({
        name: designed.length > 1 ? `${o.stage}段目` : 'オリフィス', circle: o.shape === 'circle',
        widthM: o.widthM, heightM: o.heightM, count: o.count, sillM: o.sillM,
      }))
    : hasOrifice ? [{
        name: 'オリフィス', circle: true, widthM: d.orificeDiameterM, heightM: d.orificeDiameterM,
        count: Math.max(1, Math.round(d.orificeCount)), sillM: 0,
      }] : []
  const diameterM = outlet ? outlet.diameterMm / 1000 : 0
  return {
    openings, sillAssumed: hasOrifice,
    weir: hasWeir ? { lengthM: d.weirLengthM, crestM: p.structure.waterDepthM * 0.9 } : null,
    outlet: outlet && { diameterM, slopeInv: outlet.slopeInv },
    spillway: spillway && { widthM: p.spillwayWidthM, headM: spillway.headM, shaft: Boolean(outlet) && p.shaft },
    noControl: exact !== null && exact.orifices.length === 0,
    chamberM: Math.max(1, diameterM + 0.4),
  }
}

const sizeLabel = (o: Opening) =>
  `${orificeSize({ shape: o.circle ? 'circle' : 'rect', widthM: o.widthM, heightM: o.heightM } as Parameters<typeof orificeSize>[0])} m`
const openingLabel = (o: Opening) => `${o.name}　${sizeLabel(o)}　${o.count} 個　敷高 ${m2(o.sillM)} m`

export interface WorksDrawings { front: Drawing | null; side: Drawing | null; spillway: Drawing | null; notes: string[] }

export function worksDrawings(s: StructureInput, levels: StageLevel[], bedM: number, w: DischargeWorks): WorksDrawings | null {
  if (!(s.waterDepthM > 0 && s.freeboardM >= 0)) return null
  const drawn = w.openings.length > 0 || w.weir !== null
  // 段の敷高はオリフィスの側に書く
  const main = levels.filter((l) => !l.label.includes('段目'))
  const notes = [
    ...(drawn ? [`高さは池底を 0.00 m とした値である。`,
      `壁厚 ${m2(WALL_M)} m、ますの内寸 ${m2(w.chamberM)} m${w.openings.some((o) => o.count > 1) ? '、オリフィスの間隔' : ' '}は計算で定めていない仮の値であり、詳細設計で決める。`] : []),
    ...(w.sillAssumed ? ['オリフィスの敷高は計算条件にないため、池底に置いて描いている。堆砂面との関係を確認して決める。'] : []),
    ...(drawn && w.outlet ? ['放流管の管底高は計算で定めていない。管頂が最下段の敷高を超えない位置に仮に描いている。'] : []),
    ...(drawn && !w.outlet ? ['放流管は口径を計算していないため描いていない。'] : []),
    ...(w.spillway?.shaft ? ['余水吐は立坑型のため、越流部正面図は越流幅を展開して描いている。'] : []),
    ...(w.noControl ? ['洪水調節が不要なため、オリフィスを設けない。'] : []),
  ]
  const scale = drawn ? worksScale(s, main, w) : 1
  return {
    front: drawn ? frontDrawing(s, main, bedM, w, scale) : null,
    side: drawn ? sideDrawing(s, main, bedM, w, scale) : null,
    spillway: w.spillway && w.spillway.widthM > 0 ? spillwayDrawing(s, w.spillway) : null,
    notes,
  }
}

const FRONT_WIDTH = 160, SIDE_WIDTH = 250
const POND_M = 1.2, PIPE_M = 1.8

const gapOf = (o: Opening) => Math.max(0.2, o.widthM * 0.5)
const rowWidth = (o: Opening) => o.count * o.widthM + (o.count - 1) * gapOf(o)
const wallWidth = (w: DischargeWorks) =>
  Math.max(w.chamberM, ...w.openings.map((o) => rowWidth(o) + 0.4), w.weir ? w.weir.lengthM + 0.4 : 0)
const topOf = (s: StructureInput, levels: StageLevel[]) => Math.max(s.waterDepthM + s.freeboardM, ...levels.map((l) => l.depthM))
// 放流管の管底高（仮）
const invertOf = (w: DischargeWorks) =>
  w.outlet ? Math.min(0, Math.min(...w.openings.map((o) => o.sillM), w.weir?.crestM ?? Infinity) - w.outlet.diameterM) : 0
const sideWidth = (w: DischargeWorks) => POND_M + 2 * WALL_M + w.chamberM + (w.outlet ? PIPE_M : 0.6)

// 正面図と断面図は同じ縮尺で描く
function worksScale(s: StructureInput, levels: StageLevel[], w: DischargeWorks): number {
  const top = topOf(s, levels)
  const [front, side] = w.spillway ? [190, 225] : [225, 280]      // 余水吐の図と合わせて1ページに収める
  return scaleToFit([wallWidth(w), FRONT_WIDTH], [top + 0.3, front], [sideWidth(w), SIDE_WIDTH], [top - invertOf(w) + 0.3, side])
}

function frontDrawing(s: StructureInput, levels: StageLevel[], bedM: number, w: DischargeWorks, scale: number): Drawing {
  const k = ptPerM(scale), wall = wallWidth(w), topM = s.waterDepthM + s.freeboardM
  const body = topOf(s, levels) * k, sheet = new Sheet(SHEET_WIDTH, body + 0.3 * k + 32)
  const cx = 205, yb = 8 + body, y = (d: number) => yb - d * k
  const x0 = cx - (wall * k) / 2, x1 = cx + (wall * k) / 2
  const crest = w.spillway?.shaft ? s.waterDepthM : topM        // 立坑型は設計水位が越流部の天端
  sheet.rect(x0 - 8, yb, wall * k + 16, 0.3 * k, { fill: SOIL, width: 0.8 })
  const half = w.weir ? (w.weir.lengthM * k) / 2 : 0, notch = w.weir ? Math.min(crest, w.weir.crestM) : crest
  sheet.path([
    [x0, yb], [x0, y(crest)], [cx - half, y(crest)], [cx - half, y(notch)], [cx + half, y(notch)], [cx + half, y(crest)], [x1, y(crest)], [x1, yb],
  ], { closed: true, width: 1.2 })
  for (const [d, dash] of [[s.waterDepthM, HIDDEN], [bedM, undefined]] as [number, string | undefined][]) {
    if (d > 0) sheet.line(x0 - 8, y(d), x1 + 8, y(d), 0.5, dash)
  }
  for (const o of w.openings) {
    const step = (o.widthM + gapOf(o)) * k, first = cx - (rowWidth(o) * k) / 2
    for (let i = 0; i < o.count; i++) {
      const x = first + i * step
      if (o.circle) sheet.circle(x + (o.widthM * k) / 2, y(o.sillM + o.heightM / 2), (o.widthM * k) / 2, { fill: WHITE, width: 1 })
      else sheet.rect(x, y(o.sillM + o.heightM), o.widthM * k, o.heightM * k, { fill: WHITE, width: 1 })
    }
  }
  sheet.line(cx, y(topOf(s, levels)) - 4, cx, yb, 0.3, CENTER)
  sheet.levels(x0 - 10, 'left', levels, y)
  sheet.leaders(x1 + 10, 'right', [
    ...w.openings.map((o) => ({ y: y(o.sillM + o.heightM / 2), label: openingLabel(o) })),
    ...(w.weir ? [{ y: y(w.weir.crestM), label: `越流堰　Lw = ${m2(w.weir.lengthM)} m　堰天端 ${m2(w.weir.crestM)} m` }] : []),
  ])
  sheet.dimH(x0, x1, yb + 0.3 * k + 17, `${m2(wall)} m（仮）`, yb + 0.3 * k)
  return sheet.done(`S = 1/${scale}`)
}

function sideDrawing(s: StructureInput, levels: StageLevel[], bedM: number, w: DischargeWorks, scale: number): Drawing {
  const k = ptPerM(scale), topM = s.waterDepthM + s.freeboardM, invert = invertOf(w), t = WALL_M * k
  const body = topOf(s, levels) * k, sheet = new Sheet(SHEET_WIDTH, 8 + body - invert * k + 0.3 * k + 10)
  const y0 = 8 + body, y = (d: number) => y0 - d * k
  const xp = 105, xw = xp + POND_M * k, xc = xw + t, xo = xc + w.chamberM * k, xe = xo + t
  const crest = w.spillway?.shaft ? s.waterDepthM : w.weir ? w.weir.crestM : topM
  const floor = y(invert), base = floor + 0.3 * k
  const wallOpt = { fill: '#dddddd', width: 0.9 }

  // 池の水・堆砂
  sheet.rect(xp, y(s.waterDepthM), POND_M * k, s.waterDepthM * k, { fill: WATER, width: 0 })
  if (bedM > 0) sheet.rect(xp, y(Math.min(bedM, topM)), POND_M * k, Math.min(bedM, topM) * k, { fill: SOIL, width: 0.4 })
  sheet.line(xp, y(s.waterDepthM), xw, y(s.waterDepthM), 0.6, HIDDEN)
  sheet.line(xp, y(0), xw, y(0), 1.2)

  // 底版・下流側の壁・池側の壁（オリフィスで切れる）
  sheet.rect(xw, floor, xe - xw, base - floor, wallOpt)
  sheet.rect(xo, y(topM), t, floor - y(topM), wallOpt)
  let from = invert
  for (const o of [...w.openings].sort((a, b) => a.sillM - b.sillM)) {
    if (o.sillM > from) sheet.rect(xw, y(o.sillM), t, (o.sillM - from) * k, wallOpt)
    from = Math.max(from, o.sillM + o.heightM)
    const yc = y(o.sillM + o.heightM / 2)
    sheet.line(xw - 6, yc, xc + 8, yc, 0.5)
    sheet.path([[xc + 5, yc - 1.8], [xc + 8, yc], [xc + 5, yc + 1.8]], { width: 0.5 })
  }
  if (crest > from) sheet.rect(xw, y(crest), t, (crest - from) * k, wallOpt)

  const right: { y: number; label: string }[] = []
  let xr = xe
  if (w.outlet) {
    const { diameterM, slopeInv } = w.outlet, drop = (PIPE_M + WALL_M) / slopeInv
    xr = xe + PIPE_M * k
    // 放流管（管底は下流へ 1/n で下がる）
    sheet.path([[xo, y(invert + diameterM)], [xr, y(invert + diameterM - drop)], [xr, y(invert - drop)], [xo, floor]], { closed: true, fill: WHITE, width: 1 })
    sheet.line(xo, y(invert + diameterM / 2), xr + 4, y(invert + diameterM / 2 - drop), 0.3, CENTER)
    // 給気管
    const air = Math.max(1.5, (AIR_PIPE_MM / 1000) * k), xa = xe + 0.2 * k
    sheet.rect(xa, y(topM) - 5, air, y(invert + diameterM) - y(topM) + 5, { fill: WHITE, width: 0.6 })
    right.push({ y: y(topM) - 2, label: `給気管 φ${AIR_PIPE_MM} mm（標準）` })
    sheet.line(xa + air, y(topM) - 2, xr + 6, y(topM) - 2, 0.3)
    right.push({ y: y(invert + diameterM / 2 - drop), label: `放流管 φ${Math.round(diameterM * 1000)} mm　I = 1/${slopeInv}` })
  }
  // 地盤（ますの下流側）
  sheet.line(xe, y(topM), xr + 6, y(topM), 1)
  if (right.length > 0) sheet.leaders(xr + 6, 'right', right)
  sheet.levels(xp - 2, 'left', levels, y)

  return sheet.done(`S = 1/${scale}`)
}

function spillwayDrawing(s: StructureInput, sp: { widthM: number; headM: number; shaft: boolean }): Drawing {
  const height = Math.max(s.freeboardM, sp.headM), side = 0.5, below = 0.4
  const scale = scaleToFit([sp.widthM + 2 * side, 200], [height + below, 60])
  const k = ptPerM(scale), body = height * k
  const sheet = new Sheet(SHEET_WIDTH, body + below * k + 40)
  const cx = 215, half = (sp.widthM * k) / 2, yc = 20 + body, y = (d: number) => yc - d * k
  const xl = cx - half, xr = cx + half
  sheet.rect(xl, y(sp.headM), 2 * half, sp.headM * k, { fill: WATER, width: 0 })
  sheet.path([
    [xl - side * k, yc + below * k], [xl - side * k, y(s.freeboardM)], [xl, y(s.freeboardM)], [xl, yc], [xr, yc],
    [xr, y(s.freeboardM)], [xr + side * k, y(s.freeboardM)], [xr + side * k, yc + below * k],
  ], { width: 1.2 })
  sheet.line(xl, y(sp.headM), xr, y(sp.headM), 0.6, HIDDEN)
  sheet.dimH(xl, xr, yc + below * k + 14, `越流幅 B = ${m2(sp.widthM)} m`, yc)
  sheet.leaders(xr + side * k + 4, 'right', [
    { y: y(s.freeboardM), label: `天端 ${m2(s.waterDepthM + s.freeboardM)} m` },
    { y: y(sp.headM), label: `越流水位 ${m2(s.waterDepthM + sp.headM)} m（Hs = ${sp.headM.toFixed(3)} m）` },
    { y: yc, label: `越流部の敷高 ${m2(s.waterDepthM)} m（設計水位）` },
  ])
  return sheet.done(`S = 1/${scale}`)
}
