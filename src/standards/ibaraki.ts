import type { PrefectureStandard } from './index'
import { IBARAKI_RAINFALL } from './rainfall'
import { chibaStandard } from './chiba'

export const ibarakiStandard: PrefectureStandard = {
  name: '茨城県',
  rainfall: IBARAKI_RAINFALL,
  availableReturnPeriods: [5, 10, 30, 50, 100],
}

export const prefectureStandards: Record<string, PrefectureStandard> = {
  ibaraki: ibarakiStandard,
  chiba:   chibaStandard,
}
