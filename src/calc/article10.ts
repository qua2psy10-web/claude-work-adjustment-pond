import type { RainfallCoefficients } from '../standards/rainfall'
import { calcPeakFlow, calcRainfallIntensity } from './hydrology'

// 茨城県「大規模宅地開発に伴う調整池技術基準及び解説」第10条（洪水調節容量の算定方法 その１）の条件
//   (1) 1/3 年確率までは、開発後のピーク流量を下流の流過能力 Qc まで調節する
//   (2) 1/30 年確率では、開発前のピーク流量まで調節する
//   (3) Qc が開発前の 1/3 年確率のピーク流量より大きいときは、Qc に相当する確率年 1/P を 1/3 に代える
// 降雨継続時間は「調整池等設計の手引き」表-5 による

const LOW_YEARS = 3
const EPS = 1e-9

export interface Article10Year { returnPeriodYears: number; coeff: RainfallCoefficients; intensityMmhr: number; peakM3s: number }

export interface Article10Plan {
  capacityM3s: number             // 下流の流過能力 Qc
  preTimeMin: number              // 開発前の洪水到達時間
  preRunoff: number
  areaHa: number
  years: Article10Year[]          // 開発前のピーク流量（短い確率年から計画確率年まで）
  planYears: number
  planPeakM3s: number             // 計画確率年の開発前ピーク流量
  planAllowableM3s: number        // 計画確率年の許容放流量
  lowYears: number | null         // Qc まで調節する確率年。null = 計画確率年まで Qc 以下とする（1段の調節）
  middle: Article10Year[]         // 間の確率年。開発前のピーク流量を超えないかを確かめる（解説(6)）
  specificDischarge: number       // Qc の比流量 (m³/s/km²)
  durationHours: number
}

// 比流量 (m³/s/km²) → 必要な降雨継続時間。1.0 未満は「72時間を超える」とだけあるため、96時間とする
export const OVER_72_HOURS = 96
export const rainfallHours = (q: number) => (q >= 2 - EPS ? 24 : q >= 1.5 - EPS ? 48 : q >= 1 - EPS ? 72 : OVER_72_HOURS)

export function planArticle10(p: {
  rainfall: Record<number, RainfallCoefficients>
  planYears: number; capacityM3s: number; areaHa: number; preRunoff: number; preTimeMin: number
}): Article10Plan {
  const { planYears, capacityM3s, areaHa } = p
  const years = Object.keys(p.rainfall).map(Number).filter((y) => y >= LOW_YEARS && y <= planYears).sort((a, b) => a - b)
    .map((returnPeriodYears): Article10Year => {
      const coeff = p.rainfall[returnPeriodYears]
      const intensityMmhr = calcRainfallIntensity(p.preTimeMin, coeff)
      return { returnPeriodYears, coeff, intensityMmhr, peakM3s: calcPeakFlow(p.preRunoff, intensityMmhr, areaHa) }
    })
  const planPeakM3s = years[years.length - 1].peakM3s
  // 式のある確率年のうち、開発前のピーク流量が Qc 以上となる最も短いもの（1/P の代わりに安全側をとる）
  const low = years.find((y) => y.peakM3s >= capacityM3s - EPS)
  const lowYears = low && low.returnPeriodYears < planYears ? low.returnPeriodYears : null
  const specificDischarge = (capacityM3s / areaHa) * 100
  return {
    capacityM3s, preTimeMin: p.preTimeMin, preRunoff: p.preRunoff, areaHa, years, planYears, planPeakM3s,
    planAllowableM3s: lowYears === null ? Math.min(capacityM3s, planPeakM3s) : planPeakM3s,
    lowYears,
    middle: lowYears === null ? [] : years.filter((y) => y.returnPeriodYears > lowYears && y.returnPeriodYears < planYears),
    specificDischarge, durationHours: rainfallHours(specificDischarge),
  }
}
