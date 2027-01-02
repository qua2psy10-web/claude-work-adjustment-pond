// 林地開発許可（森林法第10条の2）の技術基準データ
//（降雨強度式は rainfall.ts）
//
// 出典
// - 茨城県「林地開発許可申請の手引き」（令和5年4月）別記 7 洪水調整池等の技術的細則
// - 千葉県「林地開発許可審査基準」第2章 第2-6, 7 / 第3
// - 栃木県「林地開発許可申請の手引」（令和8年10月）第3章 審査基準、第7章 洪水調整池の設計について

export type ForestCover = 'forest' | 'grass' | 'crop' | 'bare' | 'impervious'
export type Permeability = 'low' | 'mid' | 'high'
export type DamType = 'excavated' | 'concrete' | 'fill'

export interface ForestStandard {
  prefectureName: string
  title: string
  notes: string[]
  rules: ForestRules
}

// 県により異なる計算の条件
export interface ForestRules {
  returnPeriods: number[]          // 計画確率年。降雨強度式のあるものだけを選べる
  spillwayReturnPeriods: number[]  // 余水吐の確率年。降雨強度式のある最初のものを使う
  excavatedFreeboardM: number      // 掘込式の天端高の基準値
  excavatedNote: string            // 掘込式で余水吐を計算しない理由（計算書 4.2）
  downstreamByArea: boolean        // 下流の流下能力を、流出係数を含めず面積の比だけで按分する
  channelSurvey: boolean           // 下流水路の流下能力と比流量を、断面から計算する
  advice: (damType: DamType, developmentAreaHa: number, spillwayYears: number | null) => string[]
}

// 計画確率年は30年を基本とし、河川等管理者との協議により50年
export const COMMON_FOREST_RULES: ForestRules = {
  returnPeriods: [30, 50], spillwayReturnPeriods: [200], excavatedFreeboardM: 0.3,
  excavatedNote: '掘込式のため余水吐は計上しない（溢水しても破堤のおそれがない場合）。', downstreamByArea: false, channelSurvey: false, advice: () => [],
}

// 第7章 4(2)・(3)
const TOCHIGI_RULES: ForestRules = {
  returnPeriods: [30, 50],         // 手引に50年と200年の降雨強度式がない。手入力した場合だけ使える
  spillwayReturnPeriods: [200, 100],
  excavatedFreeboardM: 0.6,
  excavatedNote: '掘込式の余水吐は本計算に含めていない（2.1 の留意事項による）。',
  downstreamByArea: true,
  channelSurvey: true,
  advice: (damType, ha, spillwayYears) => damType === 'excavated'
    ? [`手引は、余水吐を原則として${ha >= 5 ? '横越流型式（開発区域5ha以上）' : '排水塔形式（開発区域5ha未満）'}で設けるとしている。設けないことができるのは、流域貯留施設（浅い掘込式など）を完全掘込式とする場合である。掘込式の余水吐の設計流量は手引に定めがなく、本計算に含めていない。`]
    : spillwayYears === 200 ? [] : ['余水吐の設計流量は、手引の原則では 200 年確率の洪水流量による。手引に 200 年の降雨強度式がないため、100 年確率で計算した。100 年確率を使えるのは、災害が発生するおそれがないと県が認める場合に限られるため、県と協議すること。'],
}

export const FOREST_STANDARDS: Record<string, ForestStandard> = {
  ibaraki: {
    prefectureName: '茨城県',
    title: '茨城県 林地開発許可申請の手引き（令和5年4月）',
    notes: [
      '手引きは「茨城県の大規模宅地開発に伴う調整池技術基準」にもよることを求めている。フィルダムの堤体ののり面勾配（土質により上流側 1:3.0～3.5、下流側 1:2.5～3.0 以上）などの構造細目は別途確認すること。',
      '天端高の基準値（掘込式 0.3m、ダム式 越流水深+0.6m）は千葉県手引の値を準用した参考値である。上記の技術基準は、余水吐の設計流量が流れるときの水位が堤体の高さを超えないことを定めている。',
    ],
    rules: COMMON_FOREST_RULES,
  },
  chiba: {
    prefectureName: '千葉県',
    title: '千葉県 林地開発許可審査基準',
    notes: [
      '必要調節容量は簡便法による。千葉県手引は厳密計算法（後方集中型24時間降雨の貯留追跡）を標準としているため、適用可否を事前に協議すること。',
    ],
    rules: COMMON_FOREST_RULES,
  },
  tochigi: {
    prefectureName: '栃木県',
    title: '栃木県 林地開発許可申請の手引（令和8年10月）',
    notes: [
      '協議により 50 年確率とする場合は、手引に 50 年の降雨強度式がないため、管理者に確認した式を手入力して計算する。',
      '造成森林と造成緑地の流出係数は「裸地」の値とする（手引 第3章 表3 の注）。',
      '調査地点、許容放流量は、下流の河川等の管理者の同意が必要である。権限移譲市町では、その市町の定めによる。',
    ],
    rules: TOCHIGI_RULES,
  },
}

export const COVER_LABELS: Record<ForestCover, string> = {
  forest: '林地', grass: '草地', crop: '耕地', bare: '裸地', impervious: '太陽光パネル等（不浸透）',
}
export const COVERS = Object.keys(COVER_LABELS) as ForestCover[]

export const PERMEABILITY_LABELS: Record<Permeability, string> = {
  low: '浸透能小（山岳地）', mid: '浸透能中（丘陵地）', high: '浸透能大（平地）',
}

// 林地等地表状態別の流出係数 [下限, 上限]（各県共通。null は基準表に値なし）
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
