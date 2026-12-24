import { calcPeakFlow } from './hydrology'

// 浸透施設の設計浸透量と流出抑制効果（有効降雨モデル）
// 出典: 千葉県「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」第10条、
//   「同 手引の解説」3-4-2 単位設計浸透量（表3-6・表3-7）、4-4 設計浸透量、5-3(1) 有効降雨モデル

export type FacilityType = 'pit' | 'trench' | 'pavement' | 'other'

export interface Facility {
  type: FacilityType
  widthM: number        // ます・トレンチの施設幅 W
  headM: number         // 設計水頭 H
  safety: number        // 安全率 α（0 = 標準値）
  unitM3h: number       // その他: 単位設計浸透量を直接入力
  quantity: number
  onsite: boolean       // オンサイト貯留施設の集水区域に置く
}

export interface InfiltrationInput {
  enabled: boolean
  treated: Record<string, number>   // 区分 key → 浸透処理面積 (ha)
  permeabilityMh: number            // 飽和透水係数 k0 (m/h)
  groundwaterNear: boolean          // 浸透面から地下水位まで 1m 未満
  facilities: Facility[]
}

export const FACILITY_TYPES: Record<FacilityType, { label: string; unit: string; safety: number }> = {
  pit: { label: '浸透ます（正方形）', unit: '個', safety: 0.8 },
  trench: { label: '浸透トレンチ', unit: 'm', safety: 1.0 },
  pavement: { label: '透水性舗装', unit: 'm²', safety: 0.1 },
  other: { label: 'その他（単位設計浸透量を入力）', unit: '', safety: 1 },
}

export const CLOGGING_FACTOR = 0.9
export const GROUNDWATER_FACTOR = { near: 0.9, far: 1.0 }

export const newFacility = (type: FacilityType): Facility => ({
  type, quantity: 0, safety: 0, unitM3h: 0, onsite: false,
  widthM: type === 'trench' ? 0.6 : 0.7,
  headM: type === 'pavement' ? 0.3 : 0.7,
})

export const defaultInfiltrationInput = (): InfiltrationInput => ({
  enabled: false, treated: {}, permeabilityMh: 0, groundwaterNear: true,
  facilities: (['pit', 'trench', 'pavement'] as const).map(newFacility),
})

// 比浸透量 Kf (m²)。側面および底面から浸透するます・トレンチと、底面から浸透する舗装（表3-6）
export function specificInfiltration({ type, widthM: w, headM: h }: Facility): number {
  if (type === 'pavement') return 0.014 * h + 1.287
  if (type === 'trench') return 3.093 * h + (1.34 * w + 0.677)
  if (type === 'pit') {
    return w <= 1
      ? (0.12 * w + 0.985) * h * h + (7.837 * w + 0.82) * h + (2.858 * w - 0.283)
      : (-0.453 * w * w + 8.289 * w + 0.753) * h + (1.458 * w * w + 1.27 * w + 0.362)
  }
  return 0
}

export interface FacilityResult {
  facility: Facility
  specificM2: number
  factor: number          // 影響係数 C = K1・K2・α
  unitM3h: number         // 単位設計浸透量
  totalM3h: number
}

export interface InfiltrationResult {
  facilities: FacilityResult[]
  permeabilityMh: number
  groundwaterFactor: number
  designM3h: number
  treatedHa: number
  treatedRunoff: number
  untreatedHa: number
  untreatedRunoff: number
  intensityMmhr: number   // 設計浸透強度 = 設計浸透量 / (浸透処理面積 × 10)
}

interface Surface { key: string; label: string; runoff: number }

// runoffFactor: 合成流出係数の上限を適用したときの補正率（両区域の流出率に乗じる）
export function calcInfiltration(
  input: InfiltrationInput, surfaces: Surface[], areas: number[], runoffFactor: number, zone = '',
): { result: InfiltrationResult | null; error: string | null; warnings: string[] } {
  const none = { result: null, error: null, warnings: [] as string[] }
  if (!input.enabled) return none

  const treated = surfaces.map((s) => input.treated[s.key] ?? 0)
  const over = surfaces.find((_, i) => treated[i] > areas[i] + 1e-9)
  if (over) return { ...none, error: `${zone}浸透処理面積（${over.label}）が${zone}${over.label}の面積を超えています。` }

  const groundwaterFactor = input.groundwaterNear ? GROUNDWATER_FACTOR.near : GROUNDWATER_FACTOR.far
  const facilities = input.facilities.filter((f) => f.quantity > 0).map((facility): FacilityResult => {
    const specificM2 = specificInfiltration(facility)
    const other = facility.type === 'other'
    const factor = other ? 1 : CLOGGING_FACTOR * groundwaterFactor * (facility.safety || FACILITY_TYPES[facility.type].safety)
    const unitM3h = other ? facility.unitM3h : factor * input.permeabilityMh * specificM2
    return { facility, specificM2, factor, unitM3h, totalM3h: unitM3h * facility.quantity }
  })
  const designM3h = facilities.reduce((s, f) => s + f.totalM3h, 0)
  const treatedHa = treated.reduce((s, a) => s + a, 0)

  const missing = [
    treatedHa <= 0 && '浸透処理面積',
    facilities.length === 0 && '浸透施設の数量',
    input.permeabilityMh <= 0 && facilities.some((f) => f.facility.type !== 'other') && '飽和透水係数',
    facilities.some((f) => f.facility.type === 'other' && f.unitM3h <= 0) && '単位設計浸透量',
    facilities.some((f) => f.facility.type !== 'other' && (f.facility.headM <= 0
      || (f.facility.type !== 'pavement' && f.facility.widthM <= 0))) && '浸透施設の幅または設計水頭',
  ].filter(Boolean)
  if (missing.length > 0) {
    return { ...none, warnings: [`${zone}${missing.join('、')}が未入力のため、浸透施設の効果を見込んでいません。`] }
  }

  const warnings = [
    '飽和透水係数は、原則として現地浸透試験で求めた値を使用してください。急傾斜地崩壊危険区域や地すべり防止区域など、浸透により地盤の安定を損なうおそれのある区域には設置できません。',
  ]
  const outOfRange = facilities.some(({ facility: f }) => f.type !== 'other'
    && (f.headM > 1.5 || (f.type === 'trench' && f.widthM > 1.5) || (f.type === 'pit' && f.widthM > 10)))
  if (outOfRange) warnings.push('浸透施設の寸法が、比浸透量の算定式の適用範囲の目安（設計水頭・トレンチ幅 約1.5m、ます幅 10m）を超えています。')

  const untreated = areas.map((a, i) => a - treated[i])
  const untreatedHa = Math.max(0, untreated.reduce((s, a) => s + a, 0))
  const mean = (xs: number[], total: number) =>
    total > 1e-9 ? (surfaces.reduce((s, c, i) => s + c.runoff * xs[i], 0) / total) * runoffFactor : 0
  return {
    error: null, warnings,
    result: {
      facilities, permeabilityMh: input.permeabilityMh, groundwaterFactor, designM3h,
      treatedHa, treatedRunoff: mean(treated, treatedHa),
      untreatedHa, untreatedRunoff: mean(untreated, untreatedHa),
      intensityMmhr: designM3h / (treatedHa * 10),
    },
  }
}

export interface ZoneFlows { treated: number[]; untreated: number[] }

// 有効降雨モデル: 処理区域の有効降雨（f・r）から設計浸透強度を差し引いて流量に換算する
export function infiltrationFlows(rain: number[], inf: InfiltrationResult): ZoneFlows {
  return {
    treated: rain.map((r) => calcPeakFlow(1, Math.max(0, inf.treatedRunoff * r - inf.intensityMmhr), inf.treatedHa)),
    untreated: rain.map((r) => calcPeakFlow(inf.untreatedRunoff, r, inf.untreatedHa)),
  }
}
