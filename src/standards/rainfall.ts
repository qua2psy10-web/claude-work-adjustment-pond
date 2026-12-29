// 県の公表資料による地域別の確率降雨強度式（全モード共通）
//
// 出典
// - 茨城県「道路計画・設計マニュアル」第8章 表8-3-7（館野）・表8-3-8（水戸）
//   間の確率年（detailed）は、茨城県「調整池等設計の手引き」（平成10年10月改正）表-1（水戸）・表-2（館野）
//   （館野 1/50 の a は、同表の数値および つくば市「開発許可の技術基準」と整合する 1726 を採用）
// - 千葉県「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」（平成18年9月）資料-1

// r = a / (t^n + b) [mm/hr]、t: 降雨継続時間（分）
export interface RainfallCoefficients { a: number; b: number; n: number }

export interface RainfallRegion {
  name: string
  coefficients: Record<number, RainfallCoefficients> // 確率年 → 係数
  detailed?: Record<number, RainfallCoefficients>    // 茨城県の第10条の計算で使う、間の確率年を含む式
}

export interface RainfallStandard {
  source: string
  regions: Record<string, RainfallRegion>
}

const N23 = 2 / 3
const N34 = 3 / 4
const N35 = 3 / 5
const N45 = 4 / 5
const c = (a: number, n: number, b: number): RainfallCoefficients => ({ a, b, n })

export const IBARAKI_RAINFALL: RainfallStandard = {
  source: '茨城県 道路計画・設計マニュアル 第8章',
  regions: {
    mito: {
      name: '水戸',
      coefficients: {
        5: c(1411, N34, 7.63), 10: c(1765, N34, 8.22), 30: c(1402, N23, 3.48),
        50: c(1607, N23, 3.87), 100: c(1916, N23, 4.42), 200: c(2240, N23, 5.09),
      },
      detailed: {
        3: c(1182, N34, 6.89), 5: c(1411, N34, 7.63), 6: c(1494, N34, 7.82), 8: c(1640, N34, 8.09), 10: c(1765, N34, 8.22),
        15: c(1129, N23, 2.82), 20: c(1261, N23, 3.24), 30: c(1402, N23, 3.48), 50: c(1607, N23, 3.87),
        70: c(1657, N23, 3.43), 80: c(1720, N23, 3.51), 100: c(1916, N23, 4.42),
      },
    },
    tateno: {
      name: '館野',
      coefficients: {
        5: c(769, N23, 2.77), 10: c(990, N23, 3.15), 30: c(1483, N23, 4.54),
        50: c(1726, N23, 5.02), 100: c(2088, N23, 5.71), 200: c(2519, N23, 6.49),
      },
      detailed: {
        3: c(1127, N34, 7.93), 5: c(769, N23, 2.77), 8: c(908, N23, 3.0), 10: c(990, N23, 3.15),
        15: c(1178, N23, 3.75), 20: c(1286, N23, 3.92), 30: c(1483, N23, 4.54), 50: c(1726, N23, 5.02),
        70: c(1904, N23, 5.25), 80: c(2023, N23, 5.68), 100: c(2088, N23, 5.71),
      },
    },
  },
}

export const CHIBA_RAINFALL: RainfallStandard = {
  source: '千葉県 宅地開発等に伴う雨水排水・貯留浸透計画策定の手引 資料-1',
  regions: {
    chiba: {
      name: '千葉',
      coefficients: {
        5: c(1406, N34, 9.3), 10: c(1695, N34, 10.0), 30: c(2189, N34, 11.2),
        50: c(2439, N34, 11.9), 100: c(1610, N23, 5.3), 200: c(1837, N23, 5.8),
      },
    },
    abiko: {
      name: '我孫子',
      coefficients: {
        5: c(766, N23, 2.8), 10: c(586, N35, 0.7), 30: c(741, N35, 1.1),
        50: c(817, N35, 1.3), 100: c(927, N35, 1.6), 200: c(530, 1 / 2, -0.4),
      },
    },
    yokotone: {
      name: '横利根',
      coefficients: {
        5: c(900, N23, 5.4), 10: c(1914, N34, 12.3), 30: c(3458, N45, 17.1),
        50: c(3845, N45, 15.7), 100: c(4398, N45, 13.7), 200: c(4984, N45, 11.6),
      },
    },
    choshi: {
      name: '銚子',
      coefficients: {
        5: c(985, N23, 4.5), 10: c(1183, N23, 4.6), 30: c(1504, N23, 4.5),
        50: c(1654, N23, 4.3), 100: c(1862, N23, 4.1), 200: c(3587, N34, 9.8),
      },
    },
    matsudo: {
      name: '松戸',
      coefficients: {
        5: c(933, N23, 7.0), 10: c(1161, N23, 7.9), 30: c(1552, N23, 9.2),
        50: c(1745, N23, 9.6), 100: c(2015, N23, 9.9), 200: c(2283, N23, 9.7),
      },
    },
    katsuura: {
      name: '勝浦',
      coefficients: {
        5: c(3129, N45, 20.1), 10: c(3757, N45, 21.2), 30: c(4738, N45, 22.9),
        50: c(5193, N45, 23.6), 100: c(5812, N45, 24.4), 200: c(6430, N45, 25.1),
      },
    },
    tateyama: {
      name: '館山',
      coefficients: {
        5: c(1064, N23, 5.5), 10: c(1303, N23, 6.6), 30: c(3066, N34, 18.9),
        50: c(3498, N34, 20.9), 100: c(4151, N34, 23.7), 200: c(6848, N45, 39.8),
      },
    },
  },
}
