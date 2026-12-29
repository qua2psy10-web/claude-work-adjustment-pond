// 林地開発許可（森林法第10条の2）の技術基準データ
//（降雨強度式は rainfall.ts）
//
// 出典
// - 茨城県「林地開発許可申請の手引き」（令和5年4月）別記 7 洪水調整池等の技術的細則
// - 千葉県「林地開発許可審査基準」第2章 第2-6, 7 / 第3

export type ForestCover = 'forest' | 'grass' | 'crop' | 'bare' | 'impervious'
export type Permeability = 'low' | 'mid' | 'high'
export type DamType = 'excavated' | 'concrete' | 'fill'

export interface ForestStandard {
  prefectureName: string
  title: string
  notes: string[]
}

export const FOREST_STANDARDS: Record<string, ForestStandard> = {
  ibaraki: {
    prefectureName: '茨城県',
    title: '茨城県 林地開発許可申請の手引き（令和5年4月）',
    notes: [
      '手引きは「茨城県の大規模宅地開発に伴う調整池技術基準」にもよることを求めている。フィルダムの堤体ののり面勾配（土質により上流側 1:3.0～3.5、下流側 1:2.5～3.0 以上）などの構造細目は別途確認すること。',
      '天端高の基準値（掘込式 0.3m、ダム式 越流水深+0.6m）は千葉県手引の値を準用した参考値である。上記の技術基準は、余水吐の設計流量が流れるときの水位が堤体の高さを超えないことを定めている。',
    ],
  },
  chiba: {
    prefectureName: '千葉県',
    title: '千葉県 林地開発許可審査基準',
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

// 水害の防止で調べた地点の扱い
export const FLOOD_STATUS_LABELS = {
  selected: '選定（影響を最も強く受ける地点）', weaker: '選定（流下能力が著しく小さい地点）', required: '選定（管理者の判断）',
  other: '選定しない', capable: '対象外（流下できる）', minor: '対象外（増加率 1% 未満）',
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
