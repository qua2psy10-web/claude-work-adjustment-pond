import { WEIR_COEFF } from './discharge'
import { calcPeakFlow, calcRainfallIntensity } from './hydrology'
import type { RainfallCoefficients } from '../standards/rainfall'

export interface SpillwayResult {
  returnPeriod: number; intensityMmhr: number; factor: number; dischargeM3s: number; headM: number
  coeff: number                   // 越流の流量係数 C
}

// 余水吐（洪水吐き）の設計流量 Qs = 割増率 × 合理式、越流水深 Hs = (Qs / (C・B))^(2/3)
export function calcSpillway(p: {
  rainfall: Record<number, RainfallCoefficients>
  returnPeriod: number; concentrationTimeMin: number
  runoff: number; areaHa: number; factor: number; widthM: number
  coeff?: number                  // 省略時は 1.6
}): SpillwayResult {
  const coeff = p.coeff ?? WEIR_COEFF
  const r = calcRainfallIntensity(p.concentrationTimeMin, p.rainfall[p.returnPeriod])
  const q = p.factor * calcPeakFlow(p.runoff, r, p.areaHa)
  return {
    returnPeriod: p.returnPeriod, intensityMmhr: r, factor: p.factor, dischargeM3s: q,
    headM: Math.pow(q / (coeff * p.widthM), 2 / 3), coeff,
  }
}
