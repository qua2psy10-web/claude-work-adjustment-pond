import type { LandUseType } from '../types'
import type { RainfallStandard } from './rainfall'

export interface PrefectureStandard {
  name: string
  // 地域別の確率降雨強度式 r = a / (t^n + b) [mm/hr]
  rainfall: RainfallStandard
  // 土地利用別流出係数
  runoffCoefficients: Record<LandUseType, number>
  // 余裕高 (m)
  defaultFreeboardM: number
  // 最小法面勾配
  minSlopeRatio: number
  // 対応する確率年リスト
  availableReturnPeriods: number[]
}
