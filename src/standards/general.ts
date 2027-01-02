// 防災調整池（恒久施設）の県別基準データ（降雨強度式は rainfall.ts）
//
// 出典
// - 茨城県: 「茨城県の大規模宅地開発に伴う調整池技術基準及び解説」（平成10年10月1日改正。以下「技術基準」）
//     第7条 流出係数、第11条 簡便式、第12条 堆積土砂量、第17条 堤体ののり面勾配、第19条 堤頂幅・小段、第20条 余盛、
//     第10条 2段階の調節（src/calc/article10.ts）、第21条・第22条 洪水吐き、第23条 放流施設。開発面積 5ha 以上・暫定施設・高さ 15m 未満のフィルダムを主な対象とする
//   「調整池等設計の手引き」（同日改正。以下「設計の手引き」）I-4 算定方法の使い分け、III-2 放流量、計画諸元一覧表
//   開発面積 5ha 未満の堆積土砂量と余水吐、余水吐の流量係数 1.6 は、県内市の「開発行為の技術基準」による（つくば市、取手市、神栖市）
//   掘込式の切土勾配の目安は「宅地造成及び特定盛土等規制法に関する技術的基準」表4.1（調整池専用の規定ではない）
// - 千葉県: 「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」（平成18年9月）第5条～第8条、
//   「同 手引の解説」5-2 流出ハイドログラフ、5-5 貯留追跡計算、6-4 調整池の構造

import { rainfallHours } from '../calc/article10'
import type { DamType } from './forest'

export interface SurfaceClass { key: string; label: string; runoff: number; note: string }

export interface SedimentOption {
  id: string
  label: string
  rate: number              // m³/ha/年。perYear が false の場合は m³/ha
  perYear: boolean
  standardYears: number
}

export interface SlopeRule {
  minRatio: number          // 1:n の n の下限
  source: string
  pondSpecific: boolean     // 調整池を対象とした規定か（false = 一般ののり面基準）
}

// 堤体の土質ごとの、のり面勾配 1:n の n の下限
export interface FillMaterial { id: string; label: string; upstream: number; downstream: number }

export interface OutletStandard {
  source: string
  roughnessNote: string
  byLength: boolean                                                // 管長により最小管径が変わる
  minDiameterMm: (developedHa: number, lengthM: number) => number  // 0 = 規定なし
  minDiameterNote: string
  airPipeMm: (waterDepthM: number) => number                       // 給気管の標準径
  shaftSpillway: boolean                                           // 立坑型洪水吐きの規定がある
}

// source = もう一方の規模の出典、baseSource = 標準の規模の出典
export interface SpillwayAlternative { returnPeriod: number; factor: number; source: string; baseSource: string }

// 余裕高の判定。confirmed = 規定で判定、reference = 参考値との比較だけ、none = 数値の規定がない
export type FreeboardRule = 'confirmed' | 'reference' | 'none'

// 県の資料から、入力に応じて知らせる事項
export interface AdviceInput { developedHa: number; areaHa: number; allowableM3s: number; pondType: DamType; article10: boolean }

// 雨水排水計画その１の、地域別の必要洪水調節容量
export interface StorageArea { id: string; rate: number; places: string }   // rate: m³/ha
export interface Plan1Standard { dischargeRate: number; areas: StorageArea[]; note: string }

export interface GeneralStandard {
  title: string
  basisLabel: string
  surfaces: [SurfaceClass, SurfaceClass]
  runoffCap: number | null            // 合成流出係数の上限（適用は任意）
  standardReturnPeriod: number
  returnPeriodNote: string
  sediment: SedimentOption[]
  sedimentArea: 'first' | 'all'       // 堆砂量の対象面積の既定（first = 1番目の区分のみ）
  autoSediment: (developedHa: number) => string
  spillwayReturnPeriod: (developedHa: number) => number
  spillwayCoeff: number               // 余水吐の越流の流量係数
  // 資料の中で設計流量の規模が食い違う場合の、もう一方の規模。両方を計算し、大きいほうで判定する
  spillwayAlternative: ((developedHa: number) => SpillwayAlternative | null) | null
  freeboardDamM: number               // 越流水深に加える余裕
  freeboardRule: Record<DamType, FreeboardRule>
  freeboardNote: Record<DamType, string>
  exactMethod: boolean                // 厳密計算法（貯留追跡計算）を標準とする
  article10: { preRunoff: number } | null   // 茨城県の技術基準 第10条の2段階の調節を選べる。開発前の流出係数
  plan1: Plan1Standard | null         // 地域別の容量による簡便な方法（千葉県の手引 第4条）
  outlet: OutletStandard
  fillMaterials: FillMaterial[] | null
  slope: Record<DamType, SlopeRule | 'none' | null>   // none = 数値の規定がないことを確認済み、null = 未確認
  slopeNote: Record<DamType, string>
  notes: string[]
  advice?: (p: AdviceInput) => string[]
}

export const FREEBOARD_EXCAVATED_M = 0.3
export const FREEBOARD_DAM_M = 0.6
export const SPILLWAY_FACTOR = 1.2

const LARGE_HA = 5     // 技術基準が対象とする開発面積の目安

function ibarakiAdvice({ developedHa, areaHa, allowableM3s, pondType, article10 }: AdviceInput): string[] {
  const large = developedHa >= LARGE_HA
  const q = (allowableM3s / areaHa) * 100      // 比流量 m³/s/km²
  const hours = rainfallHours(q)
  const needed = hours > 72 ? '72時間を超える時間' : `${hours}時間`
  return [
    ...(large && article10 ? [] : large ? [
      '設計の手引きは、宅地造成や工業団地等の容量を技術基準第10条（1/3年と1/30年の2段階の調節）で求めることを原則とする。本計算は第11条の簡便式のため、適用の可否を県の河川課と協議すること。',
      '許容放流量は下流の流過能力の値とする（第11条）。開発前のピーク流量まで放流する場合は、第10条の方法による。',
    ] : ['技術基準の対象は開発面積 5ha 以上が目安。5ha 未満の堆砂量と余水吐は、県内市の開発行為の技術基準による。']),
    ...(allowableM3s > 0 && q < 2 - 1e-9 ? [
      `放流の比流量は ${q.toFixed(2)} m³/s/km²。設計の手引きは 2.0 以上を望ましいとし、これより小さい場合に必要な降雨継続時間を${needed}とする${article10 ? (hours > 72 ? `（数値の定めがないため ${hours}時間で計算した。県と協議すること）` : '') : '（簡便式は24時間まで）'}。`,
    ] : []),
    ...(large && pondType !== 'excavated' ? ['観測された最大の流量が 1/200 年確率の流量より大きい場合は、その 1.2 倍を余水吐の設計流量とする（第21条。本計算では比較していない）。'] : []),
    ...(pondType === 'fill' ? ['堤体は、堤頂幅 4m 以上、高さ 5～7m ごとに幅 3m 以上の小段とし、余裕高とは別に余盛（堤高 5m 以下 40cm、5～10m 50cm、10m 以上 60cm）を見込む（第19条・第20条）。設計の手引きの計画諸元一覧表には波浪を見込んだ余裕高の欄もあり、その値は県に確認すること。'] : []),
  ]
}

export const GENERAL_STANDARDS: Record<string, GeneralStandard> = {
  ibaraki: {
    title: '茨城県の大規模宅地開発に伴う調整池技術基準及び解説（平成10年10月改正）',
    basisLabel: '防災調整池',
    surfaces: [
      { key: 'developed', label: '開発する土地', runoff: 0.85, note: '開発後の状態の標準値' },
      { key: 'undeveloped', label: '開発しない土地', runoff: 0.6, note: '開発前の状態の標準値' },
    ],
    runoffCap: null,
    standardReturnPeriod: 30,
    returnPeriodNote: '調整池の洪水調節容量は 1/30 年確率で算定します。',
    sediment: [
      { id: 'large', label: '開発面積 5ha 以上: 150 m³/ha/年', rate: 150, perYear: true, standardYears: 1 },
      { id: 'small', label: '開発面積 5ha 未満: 1.5 m³/ha/年 × 10年', rate: 1.5, perYear: true, standardYears: 10 },
    ],
    sedimentArea: 'first',
    autoSediment: (ha) => (ha >= 5 ? 'large' : 'small'),
    spillwayReturnPeriod: (ha) => (ha >= LARGE_HA ? 200 : 30),
    spillwayCoeff: 1.6,               // 技術基準（第22条の解説）は 1.8 程度。越流水深を大きめに見る市の値を使う
    spillwayAlternative: (ha) => (ha >= LARGE_HA ? {
      returnPeriod: 100, factor: 1.44, source: '設計の手引き 計画諸元一覧表', baseSource: '技術基準 第21条',
    } : null),
    freeboardDamM: 0,
    freeboardRule: { excavated: 'none', concrete: 'reference', fill: 'confirmed' },
    freeboardNote: {
      excavated: '技術基準に掘込式の数値の規定はない。設計の手引きのモデル図の例 0.30 m',
      concrete: '技術基準はコンクリートダムを扱わない（第13条）。河川砂防技術基準等による。フィルダムの規定',
      fill: '余水吐の設計流量が流れるときの水位が堤体の高さを超えないこと（第21条）',
    },
    exactMethod: false,
    article10: { preRunoff: 0.6 },    // 第7条 開発前の標準値
    plan1: null,
    outlet: {
      source: '技術基準 第23条',
      roughnessNote: '技術基準の解説の値',
      byLength: true,
      minDiameterMm: (ha, lengthM) => (ha < LARGE_HA ? 0 : lengthM >= 50 ? 1000 : 600),
      minDiameterNote: '維持管理のための最小管径は 600 mm、管長 50 m 以上では 1,000 mm（開発面積 5ha 以上で判定）',
      airPipeMm: (h) => (h <= 5 ? 100 : h <= 8 ? 130 : h <= 10 ? 150 : 180),   // 表-3-6
      shaftSpillway: false,
    },
    // 表-3-4 堤体ののり面こう配
    fillMaterials: [
      { id: 'gravelly', label: '礫質土', upstream: 3, downstream: 2.5 },
      { id: 'sandy', label: '砂質土', upstream: 3.5, downstream: 3 },
      { id: 'clayLow', label: 'シルト・粘性土（ML・CL）', upstream: 3, downstream: 2.5 },
      { id: 'clayHigh', label: 'シルト・粘性土（MH・CH）、火山灰質粘性土', upstream: 3.5, downstream: 3 },
    ],
    slope: { excavated: 'none', concrete: null, fill: null },
    slopeNote: {
      excavated: '技術基準に掘込式の勾配の数値規定はない。県の切土の標準は土質と高さにより 1:0.8～1:1.5 程度（砂は 1:1.5 以上）',
      concrete: '技術基準はコンクリートダムを扱わない（第13条）。河川砂防技術基準等による',
      fill: '基礎地盤が軟弱な場合は安定計算が必要',
    },
    notes: [
      '技術基準は、下流の河川改修までの暫定的な調整池（10年程度、高さ 15m 未満）を想定し、恒久施設の基準ではないとしている。恒久施設とする場合の扱いは県に確認すること。',
      '開発後の流入時間は 5～10分程度が標準（第6条）。到達時間は、これに河道の流下時間を加えて定める。',
    ],
    advice: ibarakiAdvice,
  },
  chiba: {
    title: '千葉県 宅地開発等に伴う雨水排水・貯留浸透計画策定の手引（平成18年9月）',
    basisLabel: '防災調整池（恒久施設）',
    surfaces: [
      { key: 'impervious', label: '不浸透域', runoff: 1.0, note: '屋根、道路、舗装面、水面など' },
      { key: 'pervious', label: '浸透域', runoff: 0.6, note: '間地、裸地、芝・樹木の多い公園、山林など' },
    ],
    runoffCap: 0.9,
    standardReturnPeriod: 50,
    returnPeriodNote: '計画降雨は 1/50 年確率です（暫定調整池は 1/30 年確率とすることができます）。',
    sediment: [
      { id: 'construction', label: '造成中: 150 m³/ha/年', rate: 150, perYear: true, standardYears: 1 },
      { id: 'completed', label: '完成後: 15 m³/ha（毎年清掃を行う場合）', rate: 15, perYear: false, standardYears: 1 },
      { id: 'park', label: '完成後: 1.5 m³/ha（公園・駐車場等に利用し、洪水後に清掃する場合）', rate: 1.5, perYear: false, standardYears: 1 },
    ],
    sedimentArea: 'all',
    autoSediment: () => 'construction',
    spillwayReturnPeriod: () => 200,
    spillwayCoeff: 1.8,               // 手引の解説（6-4）式
    spillwayAlternative: null,
    freeboardDamM: FREEBOARD_DAM_M,
    freeboardRule: { excavated: 'confirmed', concrete: 'confirmed', fill: 'confirmed' },
    freeboardNote: { excavated: '', concrete: '', fill: '' },
    exactMethod: true,
    article10: null,
    // 手引 図4-1 宅地開発に伴う調節池地域別洪水調節容量図。市町村名は図にある合併前の名称
    plan1: {
      dischargeRate: 0.025,
      areas: [
        { id: '1300', rate: 1300, places: '千葉市、野田市、関宿町、流山市、柏市、沼南町、我孫子市、松戸市、市川市、浦安市、鎌ケ谷市、船橋市、習志野市、八千代市、白井市、印西市、本埜村、印旛村、栄町、成田市、富里市、酒々井町、佐倉市、四街道市、八街市、富津市。市原市・袖ケ浦市・木更津市・君津市は東京湾側の一部' },
        { id: '1450', rate: 1450, places: '神崎町、下総町、大栄町、佐原市、小見川町、栗源町、山田町、東庄町、干潟町、多古町、芝山町、八日市場市、野栄町、光町、横芝町、松尾町、山武町、成東町、蓮沼村、東金市、大網白里町、九十九里町、茂原市、白子町、長生村、一宮町、睦沢町、長柄町、長南町。市原市・袖ケ浦市・木更津市・君津市は内陸側の一部' },
        { id: '1600', rate: 1600, places: '銚子市、旭市、海上町、飯岡町、岬町、夷隅町、大原町、御宿町、勝浦市、大多喜町、天津小湊町、鴨川市、鋸南町、富山町、富浦町、丸山町、和田町、館山市、千倉町、白浜町' },
      ],
      note: '市町村名は手引の図4-1 にある合併前の名称です。市原市、袖ケ浦市、木更津市、君津市は市内で区域が分かれます。境界の近くでは、図4-1 の原図と河川管理者への確認により決めてください。',
    },
    outlet: {
      source: '手引の解説 6-4',
      roughnessNote: '手引の解説の値',
      byLength: false,
      minDiameterMm: () => 0,
      minDiameterNote: '',
      airPipeMm: () => 100,
      shaftSpillway: true,
    },
    fillMaterials: null,
    slope: {
      excavated: null,
      concrete: null,
      fill: { minRatio: 3, source: '手引の解説 6-4（上流側 1:3 以上）', pondSpecific: true },
    },
    slopeNote: {
      excavated: '手引に勾配の数値規定なし。地質に応じた安定の確認が必要',
      concrete: '手引に勾配の数値規定なし',
      fill: '下流側のり面は 1:2.5 以上の緩勾配とする（別途確認）',
    },
    notes: [
      '流出抑制施設による余水吐の設計流量の低減は見込んでいません。',
    ],
  },
}
