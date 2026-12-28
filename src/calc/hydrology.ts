import type { RainfallCoefficients } from '../standards/rainfall'

// 降雨強度 r = a / (t^n + b) [mm/hr]
export function calcRainfallIntensity(durationMin: number, { a, b, n }: RainfallCoefficients): number {
  return a / (Math.pow(durationMin, n) + b)
}

// 合理式による流出量 Q = (1/360) × C × r × A [m³/s]
export function calcPeakFlow(
  runoffCoefficient: number,
  rainfallIntensityMmhr: number,
  basinAreaHa: number,
): number {
  return (1 / 360) * runoffCoefficient * rainfallIntensityMmhr * basinAreaHa
}

// 簡便式 V = (ri − rc/2)・60・ti・f・A / 360 [m³]、rc = 360・Qa / (f・A)
// 出典: 茨城県「大規模宅地開発に伴う調整池技術基準」の算定式（つくば市「開発許可の技術基準」に掲載）
export function storageAt(
  t: number, coeff: RainfallCoefficients, rc: number, f: number, areaHa: number,
): number {
  return Math.max(0, ((calcRainfallIntensity(t, coeff) - rc / 2) * 60 * t * f * areaHa) / 360)
}

export const MAX_DURATION_MIN = 1440
export const UNCONVERGED_WARNING =
  '必要調節容量が降雨継続時間24時間で最大に達しておらず、簡便式では過小となるおそれがあります。厳密計算法で確認してください。'

export function calcSimplifiedStorage(
  coeff: RainfallCoefficients, rc: number, f: number, areaHa: number,
): { volumeM3: number; durationMin: number } {
  let best = { volumeM3: 0, durationMin: 1 }
  for (let t = 1; t <= MAX_DURATION_MIN; t++) {
    const v = storageAt(t, coeff, rc, f, areaHa)
    if (v > best.volumeM3) best = { volumeM3: v, durationMin: t }
  }
  return best
}

interface RequiredStorageParams {
  basinAreaHa: number
  runoffCoefficient: number
  allowableDischargeM3s: number
  concentrationTimeMin: number
  rainfall: RainfallCoefficients
}

interface RequiredStorageResult {
  requiredStorageM3: number
  criticalDurationMin: number
  peakFlowM3s: number
  rainfallIntensityMmhr: number
}

// 必要貯留量の算定。到達時間におけるピーク流量が許容放流量以下なら調節不要（0）とし、
// それ以外は簡便式を降雨継続時間 1〜1440 分で計算した最大値を採る
export function calcRequiredStorage(params: RequiredStorageParams): RequiredStorageResult {
  const {
    basinAreaHa: area, runoffCoefficient: f, allowableDischargeM3s: qa, concentrationTimeMin, rainfall,
  } = params

  const peakFlow = calcPeakFlow(f, calcRainfallIntensity(concentrationTimeMin, rainfall), area)
  const { volumeM3, durationMin } = peakFlow > qa
    ? calcSimplifiedStorage(rainfall, (360 * qa) / (f * area), f, area)
    : { volumeM3: 0, durationMin: concentrationTimeMin }

  return {
    requiredStorageM3: Math.ceil(volumeM3),
    criticalDurationMin: durationMin,
    peakFlowM3s: peakFlow,
    rainfallIntensityMmhr: calcRainfallIntensity(durationMin, rainfall),
  }
}

// 洪水到達時間として入力できる範囲
export const MAX_CONCENTRATION_TIME_MIN = 360
export const CONCENTRATION_TIME_ERROR = `1～${MAX_CONCENTRATION_TIME_MIN} 分の範囲で入力してください。`
export const validConcentrationTime = (min: number) => min >= 1 && min <= MAX_CONCENTRATION_TIME_MIN
