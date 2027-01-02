import type { ExactResult } from '../calc/general'
import { depthForVolume } from '../calc/structure'
import type { StructureInput } from '../types'

export interface StageLevel { depthM: number; label: string }

const f2 = (n: number) => n.toFixed(2)

// 曲線と図面に示す主な水位（池底から）
export function stageLevels({ structure, design, exact }: {
  structure: StructureInput
  design: { sedimentM3: number; requiredStorageM3: number } | null | undefined
  exact: ExactResult | null
}): StageLevel[] {
  const bed = design ? depthForVolume(structure, design.sedimentM3) : null
  // 厳密計算法では追跡計算の最高水位、簡便式では必要貯留量が収まる水位
  const high = exact ? (exact.orifices.length > 0 ? exact.governing.highWaterDepthM : null) : design ? depthForVolume(structure, design.requiredStorageM3) : null
  return [
    { name: '天端', depthM: structure.waterDepthM + structure.freeboardM },
    { name: '設計水位', depthM: structure.waterDepthM },
    { name: exact ? '最高水位' : '必要貯留量の水位', depthM: high },
    ...(exact?.orifices ?? []).filter((o) => o.stage > 1).map((o) => ({ name: `${o.stage}段目敷高`, depthM: o.sillM })),
    { name: '設計堆砂面', depthM: bed },
  ].flatMap(({ name, depthM }) => (depthM !== null && depthM > 0 ? [{ depthM, label: `${name} ${f2(depthM)} m` }] : []))
}
