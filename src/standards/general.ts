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

// 雨水排水計画その１の、地域別の必要洪水調節容量
export interface StorageArea { id: string; rate: number; places: string }   // rate: m³/ha
export interface Plan1Standard { dischargeRate: number; areas: StorageArea[]; note: string }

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
  plan1: Plan1Standard | null         // 地域別の容量による簡便な方法（千葉県の手引 第4条）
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
    plan1: null,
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
