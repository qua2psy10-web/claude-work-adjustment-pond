import type { PoolShape, PoolStage, StructureInput } from '../types'

// 不整形な池。標高ごとの水面積から、水位と水面積・容量の関係を求める
//   面積は標高の間を直線で補間し、容量は平均断面法 ΔV = (A1 + A2) / 2 × Δh を下から足し合わせる。
//   同じ標高に2つの面積を入れると、小段（水平な段）になる

export const MAX_STAGES = 20
export const newStage = (): PoolStage => ({ elevation: '', areaM2: 0 })

// 標高の入力。空欄や数値でないものは null
export function parseElevation(text: string): number | null {
  const s = text.normalize('NFKC').replace(/[−‐―－]/g, '-').trim()
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : null
}

export interface StageRow {
  elevationM: number
  depthM: number          // 池底（最も低い標高）から
  areaM2: number
  volumeM3: number        // 池底からの累計容量
}

export interface StageTable { rows: StageRow[]; errors: string[] }   // エラーがあれば rows は空

const MAX_ELEVATION = 10000
const EPS = 1e-6
const round6 = (n: number) => Math.round(n * 1e6) / 1e6

function build(stages: PoolStage[]): StageTable {
  const fail = (...errors: string[]): StageTable => ({ rows: [], errors })
  const points: { elevationM: number; areaM2: number }[] = []
  const errors: string[] = []
  stages.forEach(({ elevation, areaM2 }, i) => {
    if (elevation.trim() === '' && !(areaM2 > 0)) return          // 空の行
    const elevationM = parseElevation(elevation)
    if (elevation.trim() === '') errors.push(`${i + 1}行目の標高が未入力です。`)
    else if (elevationM === null || Math.abs(elevationM) > MAX_ELEVATION) errors.push(`${i + 1}行目の標高「${elevation}」を読み取れません。`)
    if (!(areaM2 > 0)) errors.push(`${i + 1}行目の水面積が未入力です。`)
    if (elevationM !== null) points.push({ elevationM, areaM2 })
  })
  if (errors.length > 0) return fail(...errors)
  points.sort((a, b) => a.elevationM - b.elevationM || a.areaM2 - b.areaM2)
  if (points.length < 2 || points[points.length - 1].elevationM - points[0].elevationM < EPS) {
    return fail('標高と水面積を、高さの異なる2行以上入力してください。')
  }
  const shrink = points.findIndex((p, i) => i > 0 && p.areaM2 < points[i - 1].areaM2)
  if (shrink > 0) {
    const [a, b] = [points[shrink - 1], points[shrink]]
    return fail(`標高 ${b.elevationM} m の水面積（${b.areaM2} m²）が、その下の標高 ${a.elevationM} m（${a.areaM2} m²）より小さくなっています。`)
  }
  let volumeM3 = 0
  const rows = points.map((p, i): StageRow => {
    const depthM = round6(p.elevationM - points[0].elevationM)
    if (i > 0) {
      const q = points[i - 1]
      volumeM3 += ((q.areaM2 + p.areaM2) / 2) * (depthM - round6(q.elevationM - points[0].elevationM))
    }
    return { ...p, depthM, volumeM3 }
  })
  return { rows, errors: [] }
}

// 貯留追跡で何度も呼ばれるため、同じ表の結果を使い回す（入力は書き換えず、変更のたびに新しい配列になる）
const cache = new WeakMap<PoolStage[], StageTable>()
export function stageTable(stages: PoolStage[]): StageTable {
  let table = cache.get(stages)
  if (!table) cache.set(stages, (table = build(stages)))
  return table
}

// 水深が表の範囲を超えるときは、最も高い標高の面積のまま鉛直に延ばす（容量を大きく見積もらないため）
export function stageAt(rows: StageRow[], depthM: number): { areaM2: number; volumeM3: number } {
  if (rows.length === 0) return { areaM2: 0, volumeM3: 0 }
  if (depthM <= 0) return { areaM2: rows[0].areaM2, volumeM3: 0 }
  let i = 1
  while (i < rows.length && rows[i].depthM < depthM) i++
  if (i === rows.length) {
    const top = rows[i - 1]
    return { areaM2: top.areaM2, volumeM3: top.volumeM3 + top.areaM2 * (depthM - top.depthM) }
  }
  const a = rows[i - 1], b = rows[i], x = depthM - a.depthM
  const areaM2 = a.areaM2 + ((b.areaM2 - a.areaM2) * x) / (b.depthM - a.depthM)
  return { areaM2, volumeM3: a.volumeM3 + ((a.areaM2 + areaM2) / 2) * x }
}

export function stageDepthForVolume(rows: StageRow[], volumeM3: number): number | null {
  if (volumeM3 <= 0) return 0
  if (rows.length === 0) return null
  let i = 1
  while (i < rows.length && rows[i].volumeM3 < volumeM3) i++
  const a = rows[i - 1], rest = volumeM3 - a.volumeM3
  if (i === rows.length) return a.depthM + rest / a.areaM2
  const b = rows[i]
  const s = (b.areaM2 - a.areaM2) / (b.depthM - a.depthM)      // rest = A x + s x² / 2
  return a.depthM + (2 * rest) / (a.areaM2 + Math.sqrt(a.areaM2 * a.areaM2 + 2 * s * rest))
}

// 池の形状の入力で、計算できない点
export function poolErrors(p: { shape: PoolShape; stages: PoolStage[]; waterDepthM: number }): string[] {
  if (p.shape !== 'irregular') return []
  const { rows, errors } = stageTable(p.stages)
  if (errors.length > 0) return errors
  const top = rows[rows.length - 1]
  return p.waterDepthM > top.depthM + EPS
    ? [`設計水位（標高 ${(rows[0].elevationM + p.waterDepthM).toFixed(2)} m）が、水面積を入力した最も高い標高 ${top.elevationM.toFixed(2)} m を超えています。設計水位以上の標高まで入力してください。`]
    : []
}

export const isIrregular = (s: Pick<StructureInput, 'shape'>) => s.shape === 'irregular'
export const stageRows = (s: Pick<StructureInput, 'stages'>) => stageTable(s.stages).rows

export interface VolumeStep extends StageRow {
  meanAreaM2: number | null
  heightM: number | null
  stepM3: number | null
  design: boolean         // 設計水位の行
}

// 設計水位までの容量計算表。設計水位の行は補間して加える
export function volumeSteps(rows: StageRow[], waterDepthM: number): VolumeStep[] {
  if (rows.length === 0) return []
  const below = rows.filter((r) => r.depthM < waterDepthM - EPS)
  const at = rows.filter((r) => Math.abs(r.depthM - waterDepthM) <= EPS)
  const list = [...below, ...(at.length > 0 ? at : [{
    elevationM: rows[0].elevationM + waterDepthM, depthM: waterDepthM, ...stageAt(rows, waterDepthM),
  }])]
  return list.map((r, i) => {
    const q = list[i - 1]
    return {
      ...r, design: i === list.length - 1,
      meanAreaM2: q ? (q.areaM2 + r.areaM2) / 2 : null,
      heightM: q ? r.depthM - q.depthM : null,
      stepM3: q ? r.volumeM3 - q.volumeM3 : null,
    }
  })
}

// 表計算ソフトなどから貼り付けた「標高・水面積」の2列。読めない行（見出しなど）は除く
export function parseStageText(text: string): PoolStage[] {
  return text.split(/\r?\n/).flatMap((line) => {
    const [elevation, area] = line.split('\t').map((c) => c.normalize('NFKC').replace(/,/g, '').trim())
    const areaM2 = Number(area)
    return elevation && area && parseElevation(elevation) !== null && areaM2 > 0 && areaM2 <= 1e7 ? [{ elevation, areaM2 }] : []
  })
}
