import type { PrefectureStandard } from './index'
import { CHIBA_RAINFALL } from './rainfall'

export const chibaStandard: PrefectureStandard = {
  name: '千葉県',
  rainfall: CHIBA_RAINFALL,
  availableReturnPeriods: [5, 10, 30, 50, 100],
}
