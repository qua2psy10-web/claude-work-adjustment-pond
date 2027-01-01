import type { PrefectureStandard } from './index'
import { TOCHIGI_RAINFALL } from './rainfall'

// 宅地開発の調整池は、県の審査基準（平成9年告示第380号 第26条）が確率年や堆砂量の数値を示さず、
// 「大規模宅地開発に伴う調整池技術基準（案）」（昭和62年 日本河川協会）と県の「開発許可事務の手引き」によるとしている。
// どちらも公表資料で確認できていないため、林地開発許可だけに対応する
export const tochigiStandard: PrefectureStandard = {
  name: '栃木県',
  rainfall: TOCHIGI_RAINFALL,
  availableReturnPeriods: [10, 30, 100],
  forestOnly: '栃木県は林地開発許可だけに対応しています。宅地開発の調整池は、確率年や堆砂量などの県の数値を公表資料で確認できていないため、選べません。',
}
