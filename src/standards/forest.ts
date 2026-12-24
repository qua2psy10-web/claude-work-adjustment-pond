// 林地開発許可（森林法第10条の2）の技術基準データ
//
// 出典
// - 茨城県「林地開発許可申請の手引き」（令和5年4月）別記 7 洪水調整池等の技術的細則
//   降雨強度式: 茨城県「道路計画・設計マニュアル」第8章 表8-3-7（館野）・表8-3-8（水戸）
//   （館野 1/50 の a は、同表の数値および つくば市「開発許可の技術基準」と整合する 1726 を採用）
// - 千葉県「林地開発許可審査基準」第2章 第2-6, 7 / 第3
//   降雨強度式: 千葉県「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」（平成18年9月）資料-1

export type ForestCover = 'forest' | 'grass' | 'crop' | 'bare' | 'impervious'
export type Permeability = 'low' | 'mid' | 'high'
export type DamType = 'excavated' | 'concrete' | 'fill'

// r = a / (t^n + b) [mm/hr]、t: 降雨継続時間（分）
export interface ForestRainfallCoefficients { a: number; b: number; n: number }

export interface ForestRegion {
  name: string
  rainfall: Record<number, ForestRainfallCoefficients>
}

export interface ForestStandard {
  prefectureName: string
  title: string
  rainfallSource: string
  regions: Record<string, ForestRegion>
  notes: string[]
}

const N23 = 2 / 3
const N34 = 3 / 4
const N35 = 3 / 5
const N45 = 4 / 5
const c = (a: number, n: number, b: number): ForestRainfallCoefficients => ({ a, b, n })

export const FOREST_STANDARDS: Record<string, ForestStandard> = {
  ibaraki: {
    prefectureName: '茨城県',
    title: '茨城県 林地開発許可申請の手引き（令和5年4月）',
    rainfallSource: '茨城県 道路計画・設計マニュアル 第8章',
    regions: {
      mito: {
        name: '水戸',
        rainfall: {
          5: c(1411, N34, 7.63), 10: c(1765, N34, 8.22), 30: c(1402, N23, 3.48),
          50: c(1607, N23, 3.87), 100: c(1916, N23, 4.42), 200: c(2240, N23, 5.09),
        },
      },
      tateno: {
        name: '館野',
        rainfall: {
          5: c(769, N23, 2.77), 10: c(990, N23, 3.15), 30: c(1483, N23, 4.54),
          50: c(1726, N23, 5.02), 100: c(2088, N23, 5.71), 200: c(2519, N23, 6.49),
        },
      },
    },
    notes: [
      '手引きは「茨城県の大規模宅地開発に伴う調整池技術基準」にもよることを求めている。同基準の構造細目は別途確認すること。',
      '天端高の基準値（掘込式 0.3m、ダム式 越流水深+0.6m）は千葉県手引の値を準用した参考値である。',
    ],
  },
  chiba: {
    prefectureName: '千葉県',
    title: '千葉県 林地開発許可審査基準',
    rainfallSource: '千葉県 宅地開発等に伴う雨水排水・貯留浸透計画策定の手引 資料-1',
    regions: {
      chiba: {
        name: '千葉',
        rainfall: {
          5: c(1406, N34, 9.3), 10: c(1695, N34, 10.0), 30: c(2189, N34, 11.2),
          50: c(2439, N34, 11.9), 100: c(1610, N23, 5.3), 200: c(1837, N23, 5.8),
        },
      },
      abiko: {
        name: '我孫子',
        rainfall: {
          5: c(766, N23, 2.8), 10: c(586, N35, 0.7), 30: c(741, N35, 1.1),
          50: c(817, N35, 1.3), 100: c(927, N35, 1.6), 200: c(530, 1 / 2, -0.4),
        },
      },
      yokotone: {
        name: '横利根',
        rainfall: {
          5: c(900, N23, 5.4), 10: c(1914, N34, 12.3), 30: c(3458, N45, 17.1),
          50: c(3845, N45, 15.7), 100: c(4398, N45, 13.7), 200: c(4984, N45, 11.6),
        },
      },
      choshi: {
        name: '銚子',
        rainfall: {
          5: c(985, N23, 4.5), 10: c(1183, N23, 4.6), 30: c(1504, N23, 4.5),
          50: c(1654, N23, 4.3), 100: c(1862, N23, 4.1), 200: c(3587, N34, 9.8),
        },
      },
      matsudo: {
        name: '松戸',
        rainfall: {
          5: c(933, N23, 7.0), 10: c(1161, N23, 7.9), 30: c(1552, N23, 9.2),
          50: c(1745, N23, 9.6), 100: c(2015, N23, 9.9), 200: c(2283, N23, 9.7),
        },
      },
      katsuura: {
        name: '勝浦',
        rainfall: {
          5: c(3129, N45, 20.1), 10: c(3757, N45, 21.2), 30: c(4738, N45, 22.9),
          50: c(5193, N45, 23.6), 100: c(5812, N45, 24.4), 200: c(6430, N45, 25.1),
        },
      },
      tateyama: {
        name: '館山',
        rainfall: {
          5: c(1064, N23, 5.5), 10: c(1303, N23, 6.6), 30: c(3066, N34, 18.9),
          50: c(3498, N34, 20.9), 100: c(4151, N34, 23.7), 200: c(6848, N45, 39.8),
        },
      },
    },
    notes: [
      '必要調節容量は簡便法による。千葉県手引は厳密計算法（後方集中型24時間降雨の貯留追跡）を標準としているため、適用可否を事前に協議すること。',
    ],
  },
}

// 設計に用いる確率年: 30年を基本とし、河川等管理者との協議により50年
export const FOREST_RETURN_PERIODS = [30, 50]
export const SPILLWAY_RETURN_PERIOD = 200

export const COVER_LABELS: Record<ForestCover, string> = {
  forest: '林地', grass: '草地', crop: '耕地', bare: '裸地', impervious: '太陽光パネル等（不浸透）',
}
export const COVERS = Object.keys(COVER_LABELS) as ForestCover[]

export const PERMEABILITY_LABELS: Record<Permeability, string> = {
  low: '浸透能小（山岳地）', mid: '浸透能中（丘陵地）', high: '浸透能大（平地）',
}

// 林地等地表状態別の流出係数 [下限, 上限]（両県共通。null は基準表に値なし）
export const FOREST_RUNOFF: Record<ForestCover, Record<Permeability, [number, number] | null>> = {
  forest:     { low: [0.6, 0.7], mid: [0.5, 0.6], high: [0.3, 0.5] },
  grass:      { low: [0.7, 0.8], mid: [0.6, 0.7], high: [0.4, 0.6] },
  crop:       { low: null,       mid: [0.7, 0.8], high: [0.5, 0.7] },
  bare:       { low: [1.0, 1.0], mid: [0.9, 1.0], high: [0.8, 0.9] },
  impervious: { low: [1.0, 1.0], mid: [0.9, 1.0], high: [0.9, 0.9] },
}

// 開発行為に係る区域1haあたり年間堆砂量 (m³/ha/年)
export const SEDIMENT_RATES = [
  { value: 200, label: '200（目立った表面侵食のおそれなし）' },
  { value: 400, label: '400（標準）' },
  { value: 600, label: '600（脆弱な土壌で全面的に侵食のおそれ）' },
]

export const DAM_TYPE_LABELS: Record<DamType, string> = {
  excavated: '掘込式', concrete: 'コンクリートダム', fill: 'フィルダム（築堤）',
}
