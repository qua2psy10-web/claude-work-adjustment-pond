// 防災調整池（恒久施設）の県別基準データ（降雨強度式は rainfall.ts）
//
// 出典
// - 茨城県: 流出係数・確率年・堆積土砂量・余水吐は、県の調整池基準を引用する市の「開発行為の技術基準」による
//     つくば市「開発許可の技術基準」(3)調整池・計算例、取手市・神栖市「開発行為の技術基準」(3)調整池
//   のり面勾配は「宅地造成及び特定盛土等規制法に関する技術的基準」表4.1・表4.2（調整池専用の規定ではない）
//   ※「茨城県の大規模宅地開発に伴う調整池技術基準及び解説」の原本は未入手。余裕高・堤体勾配は未確認
// - 千葉県: 「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」（平成18年9月）第5条～第8条、
//   「同 手引の解説」5-2 流出ハイドログラフ、5-5 貯留追跡計算、6-4 調整池の構造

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

export interface GeneralStandard {
  title: string
  surfaces: [SurfaceClass, SurfaceClass]
  runoffCap: number | null            // 合成流出係数の上限（適用は任意）
  standardReturnPeriod: number
  returnPeriodNote: string
  sediment: SedimentOption[]
  sedimentArea: 'first' | 'all'       // 堆砂量の対象面積の既定（first = 1番目の区分のみ）
  autoSediment: (developedHa: number) => string
  spillwayReturnPeriod: (developedHa: number) => number
  spillwayCoeff: number               // 余水吐の越流の流量係数
  freeboardConfirmed: boolean
  exactMethod: boolean                // 厳密計算法（貯留追跡計算）を標準とする
  outletPipe: boolean                 // 放流管の口径の規定がある
  slope: Record<DamType, SlopeRule | null>
  slopeNote: Record<DamType, string>
  notes: string[]
}

export const FREEBOARD_EXCAVATED_M = 0.3
export const FREEBOARD_DAM_M = 0.6
export const SPILLWAY_FACTOR = 1.2

// 30度 = 1:1.73
const SLOPE_30DEG = 1 / Math.tan(Math.PI / 6)

export const GENERAL_STANDARDS: Record<string, GeneralStandard> = {
  ibaraki: {
    title: '茨城県 開発行為の技術基準（県内市の公表資料による）',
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
    spillwayReturnPeriod: (ha) => (ha >= 5 ? 200 : 30),
    spillwayCoeff: 1.6,
    freeboardConfirmed: false,
    exactMethod: false,
    outletPipe: false,
    slope: {
      excavated: null,
      concrete: null,
      fill: { minRatio: SLOPE_30DEG, source: '県の盛土の基準（原則30度以下）', pondSpecific: false },
    },
    slopeNote: {
      excavated: '調整池の規定は未確認。県の切土の標準は土質と高さにより 1:0.8～1:1.5 程度（砂は 1:1.5 以上）',
      concrete: '調整池の規定は未確認',
      fill: '調整池の規定は未確認。県の盛土の標準は土質と高さにより 1:1.5～1:2.0',
    },
    notes: [
      '余裕高と堤体の勾配を定める「茨城県の大規模宅地開発に伴う調整池技術基準及び解説」は未確認です。県または市町村の担当課に確認してください。',
      '開発面積 5ha 以上では、1/3 年確率の洪水を下流の流下能力まで調節する条件も満たす必要があります（本計算の対象外）。',
    ],
  },
  chiba: {
    title: '千葉県 宅地開発等に伴う雨水排水・貯留浸透計画策定の手引（平成18年9月）',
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
    freeboardConfirmed: true,
    exactMethod: true,
    outletPipe: true,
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
