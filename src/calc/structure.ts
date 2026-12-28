import type { PoolShape, PoolStage } from '../types'
import { stageAt, stageDepthForVolume, stageTable } from './stages'

interface PoolVolumeParams {
  shape: PoolShape
  bottomWidthM: number
  poolLengthM: number
  slopeRatio: number  // 1:n の n
  waterDepthM: number
  stages?: PoolStage[]
}

const rowsOf = (stages: PoolStage[] | undefined) => (stages ? stageTable(stages).rows : [])

// 池の貯留容量を計算する
export function calcPoolVolume(params: PoolVolumeParams): number {
  const { shape, bottomWidthM, poolLengthM, slopeRatio, waterDepthM } = params
  if (shape === 'irregular') return stageAt(rowsOf(params.stages), waterDepthM).volumeM3
  if (shape === 'rectangular') {
    return bottomWidthM * waterDepthM * poolLengthM
  }
  // 台形断面: 面積 = (底辺 + 上辺) / 2 × 高さ
  const topWidth = bottomWidthM + 2 * slopeRatio * waterDepthM
  const crossSectionArea = ((bottomWidthM + topWidth) / 2) * waterDepthM
  return crossSectionArea * poolLengthM
}

// 貯留追跡で何度も呼ぶための、水深 → 容量の関数。calcPoolVolume と同じ値を返す
export function poolVolumeFn(pool: Omit<PoolVolumeParams, 'waterDepthM'>): (waterDepthM: number) => number {
  const { shape, bottomWidthM: b, poolLengthM: length, slopeRatio } = pool
  if (shape === 'irregular') {
    const rows = rowsOf(pool.stages)
    return (h) => stageAt(rows, h).volumeM3
  }
  const n = shape === 'rectangular' ? 0 : slopeRatio
  return (h) => ((b + (b + 2 * n * h)) / 2) * h * length
}

// 水深 h のときの水面積。容量の式と同じく、長さ方向の端は鉛直とする
export function calcPoolArea({ shape, bottomWidthM, poolLengthM, slopeRatio, waterDepthM, stages }: PoolVolumeParams): number {
  if (shape === 'irregular') return stageAt(rowsOf(stages), waterDepthM).areaM2
  return (bottomWidthM + (shape === 'rectangular' ? 0 : 2 * slopeRatio * waterDepthM)) * poolLengthM
}

// 容量が volumeM3 になる水深。池の寸法が未入力で求まらないときは null
export function depthForVolume(pool: Omit<PoolVolumeParams, 'waterDepthM'>, volumeM3: number): number | null {
  const { shape, bottomWidthM: b, poolLengthM, slopeRatio } = pool
  if (shape === 'irregular') return stageDepthForVolume(rowsOf(pool.stages), volumeM3)
  if (volumeM3 <= 0) return 0
  if (poolLengthM <= 0) return null
  const area = volumeM3 / poolLengthM          // 断面積 = b h + n h²
  const n = shape === 'rectangular' ? 0 : slopeRatio
  if (n <= 0) return b > 0 ? area / b : null
  return (Math.sqrt(b * b + 4 * n * area) - b) / (2 * n)
}

interface StructureInputCalc {
  shape: PoolShape
  bottomWidthM: number
  poolLengthM: number
  waterDepthM: number
  slopeRatio: number
  freeboardM: number
  requiredStorageM3: number
  stages?: PoolStage[]
}

export interface StructureCalcResult {
  actualVolumeM3: number
  waterDepthM: number
  totalDepthM: number
  topWidthM: number | null   // 不整形な池では定まらない
  isCapacityOk: boolean
}

// 構造設計の計算結果をまとめて返す
// 設計者が寸法（幅・長さ・水深）を入力 → 実容量を計算 → 必要貯留量と比較
export function calcStructureResult(params: StructureInputCalc): StructureCalcResult {
  const { shape, bottomWidthM, waterDepthM, slopeRatio, freeboardM, requiredStorageM3 } = params

  const actualVolumeM3 = calcPoolVolume(params)
  const topWidthM = shape === 'rectangular'
    ? bottomWidthM
    : bottomWidthM + 2 * slopeRatio * waterDepthM
  const totalDepthM = waterDepthM + freeboardM

  return {
    actualVolumeM3: Math.round(actualVolumeM3),
    waterDepthM,
    totalDepthM: Math.round(totalDepthM * 100) / 100,
    topWidthM: shape === 'irregular' ? null : Math.round(topWidthM * 100) / 100,
    isCapacityOk: Math.round(actualVolumeM3) >= requiredStorageM3,
  }
}
