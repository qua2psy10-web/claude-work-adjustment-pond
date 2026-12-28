import type { Plan1Standard, StorageArea } from '../standards/general'
import type { StructureInput } from '../types'
import { MAX_ORIFICE_M, MIN_ORIFICE_M, stageDischarge, type OrificeShape, type PondOrifice } from './orifice'
import { depthForVolume } from './structure'

// 千葉県の手引 第4条 雨水排水計画その１
//   必要洪水調節容量 = 地域別の1ha当たりの容量 × 流域面積、許容放流量 = 0.025 m³/s/ha × 流域面積
//   オリフィスは、計画高水位（設計水深）での放流量が許容放流量以下となるように決める（様式-4 の式）

export interface Plan1Result {
  area: StorageArea
  dischargeRate: number           // m³/s/ha
  allowableM3s: number
  floodStorageM3: number
  orifice: PondOrifice            // 敷高は設計堆砂面
  autoSized: boolean
  headM: number                   // 敷高から計画高水位まで
  maxOutflowM3s: number           // 計画高水位での放流量
  warnings: string[]
}

export function calcPlan1(p: {
  standard: Plan1Standard; area: StorageArea; basinAreaHa: number; sedimentM3: number; structure: StructureInput
  orifice: { shape: OrificeShape; widthM: number; heightM: number; count: number; coeff: number }
}): Plan1Result {
  const { standard, area, basinAreaHa, structure, orifice: input } = p
  const allowableM3s = standard.dischargeRate * basinAreaHa
  const depth = structure.waterDepthM
  const sillM = Math.min(depth, depthForVolume(structure, p.sedimentM3) ?? depth)
  const headM = depth - sillM
  const of = (widthM: number, heightM: number): PondOrifice => ({ ...input, stage: 1, widthM, heightM, sillM })

  const autoSized = input.widthM <= 0 || input.heightM <= 0
  let orifice = of(input.widthM, input.heightM)
  if (autoSized) {
    let lo = 0, hi = headM > 0 ? MAX_ORIFICE_M * 1000 : 1    // 1mm 単位
    while (hi - lo > 1) {
      const mm = Math.floor((lo + hi) / 2)
      if (stageDischarge(of(mm / 1000, mm / 1000), depth) <= allowableM3s) lo = mm; else hi = mm
    }
    orifice = of(lo / 1000, lo / 1000)
  }
  const maxOutflowM3s = stageDischarge(orifice, depth)

  const warnings: string[] = []
  if (headM <= 0) {
    warnings.push('設計堆砂面が設計水深以上のため、オリフィスを決められません。③構造設計で池の寸法を見直してください。')
  } else if (Math.min(orifice.widthM, orifice.heightM) < MIN_ORIFICE_M - 1e-9) {
    warnings.push('オリフィスが標準の最小寸法（5 cm、手引の解説 6-3 を準用）より小さくなっています。閉塞しやすいため、寸法を見直してください。')
  }
  if (maxOutflowM3s > allowableM3s + 1e-9) {
    warnings.push('最大放流量が許容放流量を超えています。④放流設備でオリフィスの寸法を見直してください。')
  }
  // 必要容量は放流量が許容放流量に近いことを前提とするため、小さすぎる寸法を知らせる
  if (!autoSized && headM > 0 && maxOutflowM3s < 0.9 * allowableM3s) {
    warnings.push('オリフィスの放流量が許容放流量の 9 割に届きません。様式-4 の式で求まる寸法より小さく、洪水時にたまる量が必要洪水調節容量を超えるおそれがあります。寸法を見直してください。')
  }
  return {
    area, dischargeRate: standard.dischargeRate, allowableM3s, floodStorageM3: Math.ceil(area.rate * basinAreaHa - 1e-6),
    orifice, autoSized, headM, maxOutflowM3s, warnings,
  }
}
