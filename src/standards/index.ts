import type { RainfallStandard } from './rainfall'

export interface PrefectureStandard {
  name: string
  // 地域別の確率降雨強度式 r = a / (t^n + b) [mm/hr]
  rainfall: RainfallStandard
  // 対応する確率年リスト
  availableReturnPeriods: number[]
}
