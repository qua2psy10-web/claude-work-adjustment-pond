import type { PrefectureStandard } from './index'
import { IBARAKI_RAINFALL } from './rainfall'
import { chibaStandard } from './chiba'

// 流出係数・余裕高・法面勾配は代表値であり、県の公表資料との照合は行っていない
export const ibarakiStandard: PrefectureStandard = {
  name: '茨城県',
  rainfall: IBARAKI_RAINFALL,
  runoffCoefficients: {
    residential_high: 0.80,
    residential_low:  0.65,
    commercial:       0.85,
    industrial:       0.70,
    paddy:            0.70,
    upland:           0.55,
    forest:           0.35,
    road:             0.90,
  },
  defaultFreeboardM: 0.30,
  minSlopeRatio: 1.5,
  availableReturnPeriods: [5, 10, 30, 50, 100],
}

export const prefectureStandards: Record<string, PrefectureStandard> = {
  ibaraki: ibarakiStandard,
  chiba:   chibaStandard,
}
