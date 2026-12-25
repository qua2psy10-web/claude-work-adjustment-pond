import { CLOGGING_FACTOR, GROUNDWATER_FACTOR, specificInfiltration, newFacility } from './infiltration'
import { MIN_ORIFICE_M } from './onsite'
import {
  routeInfiltrationStorage, routeStorage, sizeSquareOrifice, type RectOrifice, type RoutingResult,
} from './routing'

// 砕石空隙貯留浸透施設（空隙への貯留と、底面からの浸透）
// 出典: 千葉県「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」第11条(4)、
//   「同 手引の解説」3-4-2(3) 単位貯留量、表3-7 単位設計浸透量、5-3(3) 貯留浸透モデル、6-2-5 構造

export const GRAVEL_POROSITY = 0.4              // 3～4号単粒度砕石
export const GRAVEL_CLOGGING_DIVISOR = 1.2      // 目詰まりによる空隙の減少を見込み、貯留量を 1.2 で除す
export const GRAVEL_SAFETY = 1.0                // 安全率 α
const STANDARD_THICKNESS_M = 1                  // 砕石層の層厚は 1m 程度とする
const ORIFICE_COEFF = 0.6

export interface GravelInput {
  enabled: boolean
  catchment: Record<string, number>   // 区分 key → 集水面積 (ha)。流域面積の内数
  planAreaM2: number                  // 設置面積
  thicknessM: number                  // 砕石層の厚さ
  sandM: number                       // 敷砂の厚さ（設計水頭に含め、貯留量には含めない）
  permeabilityMh: number
  groundwaterNear: boolean
  hasOrifice: boolean                 // オリフィス付き排水人孔を設ける
  allowableM3s: number                // 0 = 調整池と同じ比流量
  orificeM: number                    // 正方形の一辺。0 = 自動
}

export const defaultGravelInput = (): GravelInput => ({
  enabled: false, catchment: {}, planAreaM2: 0, thicknessM: STANDARD_THICKNESS_M, sandM: 0.1,
  permeabilityMh: 0, groundwaterNear: true, hasOrifice: false, allowableM3s: 0, orificeM: 0,
})

export interface GravelResult {
  input: GravelInput
  areaHa: number
  runoff: number
  headM: number                 // 設計水頭 = 砕石層 + 敷砂
  specificM2: number            // 比浸透量（1m² 当たり）
  factor: number                // C = K1・K2・α
  groundwaterFactor: number
  unitM3h: number               // 単位設計浸透量 (m³/h/m²)
  designM3h: number
  unitStorageM: number          // 単位貯留量 (m³/m²)
  capacityM3: number            // 設計貯留量
  allowableM3s: number | null   // オリフィスを設ける場合のみ
  allowableAuto: boolean
  orifice: RectOrifice | null
  autoSized: boolean
  peakInflowM3s: number
  peakOutflowM3s: number        // 調整池への最大流出量（オリフィス + 満杯後の流出）
  routing: RoutingResult        // rows の流入量は浸透量を差し引く前の値
  infiltrationRows: number[]    // rows と同じ時刻の浸透量 (m³/s)
  storageM3: number
  isFull: boolean
  drainMin: number | null       // 降雨終了から空になるまで（オリフィスなしの場合のみ）
  warnings: string[]
}

export function gravelMissing(input: GravelInput): string[] {
  const catchment = Object.values(input.catchment).reduce((s, a) => s + a, 0)
  return [
    catchment <= 0 && '集水面積', input.planAreaM2 <= 0 && '設置面積',
    input.thicknessM <= 0 && '砕石層の厚さ', input.permeabilityMh <= 0 && '飽和透水係数',
  ].filter((s): s is string => Boolean(s))
}

export function calcGravel(p: {
  input: GravelInput; areaHa: number; runoff: number
  rain: number[]; tc: number; inflow: number[]
  specificDischarge: number     // 調整池の許容放流比流量 (m³/s/ha)
}): GravelResult {
  const { input, rain, tc, inflow, areaHa } = p
  const { planAreaM2, thicknessM, sandM } = input
  const headM = thicknessM + sandM
  const kf = (h: number) => specificInfiltration({ ...newFacility('pavement'), headM: h })   // 底面から浸透する施設の式
  const groundwaterFactor = input.groundwaterNear ? GROUNDWATER_FACTOR.near : GROUNDWATER_FACTOR.far
  const factor = CLOGGING_FACTOR * groundwaterFactor * GRAVEL_SAFETY
  const m3hAt = (h: number) => factor * input.permeabilityMh * kf(h) * planAreaM2
  const designM3h = m3hAt(headM)
  const designM3s = designM3h / 3600
  const unitVoid = GRAVEL_POROSITY / GRAVEL_CLOGGING_DIVISOR
  const capacityM3 = planAreaM2 * thicknessM * unitVoid
  const peakInflowM3s = Math.max(...inflow)
  const warnings: string[] = []

  let routing: RoutingResult
  let infiltrationRows: number[]
  let orifice: RectOrifice | null = null
  let allowableM3s: number | null = null
  const autoSized = input.hasOrifice && input.orificeM <= 0

  if (!input.hasOrifice) {
    // 貯留浸透モデル: 満杯になるまでは流出せず、満杯後は流入量から設計浸透量を差し引いた分が流出する
    const r = routeInfiltrationStorage({
      rain, tc, inflow, capacityM3,
      depthAt: (v) => v / (planAreaM2 * unitVoid),
      infiltrationAt: (depth) => m3hAt(sandM + depth) / 3600,
    })
    routing = r.routing
    infiltrationRows = r.infiltrationRows
    if (routing.maxOverflowM3s > 0) {
      warnings.push(`砕石空隙貯留浸透施設は計画降雨の途中で満杯になります（設計貯留量 ${Math.floor(capacityM3 + 1e-6).toLocaleString()} m³）。満杯後は、流入量から設計浸透量を差し引いた分が調整池に流入するものとして計算しています。`)
    }
  } else {
    // オリフィスを設ける場合は「浸透施設との併用」と同じ扱い: 設計浸透量を差し引いた流入量を貯留追跡する
    allowableM3s = input.allowableM3s || p.specificDischarge * areaHa
    const net = inflow.map((q) => Math.max(0, q - designM3s))
    const route = (o: RectOrifice, untilPeak = false) => routeStorage({
      rain, tc, inflow: net, volumeAt: (h) => planAreaM2 * unitVoid * h, orifice: o, untilPeak, fullDepthM: thicknessM,
    })
    const square = (m: number): RectOrifice => ({ widthM: m, heightM: m, count: 1, coeff: ORIFICE_COEFF })
    // 絞る必要がないときに、自動設定の寸法が際限なく大きくならないようにする
    const size = !autoSized ? input.orificeM
      : Math.min(thicknessM, Math.max(MIN_ORIFICE_M, sizeSquareOrifice((o) => route(o, true), allowableM3s, 1, ORIFICE_COEFF).widthM))
    orifice = square(size)
    const r = route(orifice)
    const sub = (inflow.length - 1) / (r.rows.length - 1)
    routing = { ...r, rows: r.rows.map((row, i) => ({ ...row, inflowM3s: inflow[i * sub] })) }
    infiltrationRows = routing.rows.map((row) => Math.min(row.inflowM3s, designM3s))
    if (routing.maxOverflowM3s > 0) {
      warnings.push(`砕石空隙貯留浸透施設は計画降雨の途中で満杯になります（設計貯留量 ${Math.floor(capacityM3 + 1e-6).toLocaleString()} m³）。あふれた分は調整池に流入するものとして計算しています。`)
    }
    if (size < MIN_ORIFICE_M - 1e-9) warnings.push('砕石空隙貯留浸透施設のオリフィスが 5 cm 角より小さくなっています。')
    if (routing.maxOutflowM3s > allowableM3s + 1e-9) {
      warnings.push(`砕石空隙貯留浸透施設のオリフィスからの最大放流量 ${routing.maxOutflowM3s.toFixed(3)} m³/s が、施設の許容放流量 ${allowableM3s.toFixed(3)} m³/s を超えています。${autoSized ? 'オリフィスを最小寸法（5 cm 角）としたためです。' : ''}`)
    }
  }

  if (planAreaM2 > areaHa * 10000 + 0.5) warnings.push('砕石空隙貯留浸透施設の設置面積が集水面積を超えています。')
  if (Math.abs(thicknessM - STANDARD_THICKNESS_M) > 0.5) {
    warnings.push('砕石層の厚さが、手引の解説の目安（1 m 程度）から離れています。')
  }
  warnings.push('砕石空隙貯留浸透施設には、土砂の流入を防ぐ泥溜ますと、オーバーフロー管またはオリフィス付き人孔が必要です。飽和透水係数は、原則として現地浸透試験の値を使用してください。')

  const rainEnd = rain.length * tc
  // オリフィスを設ける方式は、降雨後に底面から浸透する分を計算に含めないため、排水時間を求めない
  const empty = input.hasOrifice ? undefined : routing.rows.find((r) => r.t >= rainEnd && r.volumeM3 <= 1e-6)
  return {
    input, areaHa, runoff: p.runoff, headM, specificM2: kf(headM), factor, groundwaterFactor,
    unitM3h: designM3h / planAreaM2, designM3h, unitStorageM: thicknessM * unitVoid, capacityM3,
    allowableM3s, allowableAuto: input.allowableM3s <= 0, orifice, autoSized,
    peakInflowM3s, peakOutflowM3s: Math.max(...routing.outflow), routing, infiltrationRows,
    storageM3: Math.ceil(routing.maxVolumeM3 - 1e-6), isFull: routing.maxOverflowM3s > 0,
    drainMin: empty ? empty.t - rainEnd : null, warnings,
  }
}
