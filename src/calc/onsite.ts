import { routeStorage, sizeSquareOrifice, type RectOrifice, type RoutingResult } from './routing'

// オンサイト貯留施設（駐車場・広場などでの浅い貯留）の貯留追跡計算
// 出典: 千葉県「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引」第11条、
//   「同 手引の解説」4-5 貯留可能容量、6-3 構造、計算例-1「6. オンサイト貯留を併用した場合の計算例」

export interface OnsiteInput {
  enabled: boolean
  catchment: Record<string, number>     // 区分 key → 集水面積 (ha)。流域面積の内数
  infiltrated: Record<string, number>   // 区分 key → 集水面積のうち浸透処理面積 (ha)
  storageAreaM2: number
  maxDepthM: number                     // 地盤面からの最大貯留水深
  gutterDepthM: number                  // 地盤面から側溝の底（オリフィス敷高）まで
  allowableM3s: number                  // 0 = 調整池と同じ比流量
  orificeM: number                      // 正方形の一辺。0 = 自動
}

export const PARKING_DEPTH_LIMIT_M = 0.3
export const MIN_ORIFICE_M = 0.05
const ORIFICE_COEFF = 0.6

export const defaultOnsiteInput = (): OnsiteInput => ({
  enabled: false, catchment: {}, infiltrated: {}, storageAreaM2: 0,
  maxDepthM: PARKING_DEPTH_LIMIT_M, gutterDepthM: 0.3, allowableM3s: 0, orificeM: 0,
})

export interface OnsiteResult {
  areaHa: number
  runoff: number
  storageAreaM2: number
  maxDepthM: number
  gutterDepthM: number
  capacityM3: number
  allowableM3s: number
  allowableAuto: boolean
  orifice: RectOrifice
  autoSized: boolean
  peakInflowM3s: number
  routing: RoutingResult        // 水深は側溝の底から
  storageM3: number             // 最大貯留量
  depthM: number                // 地盤面からの最大水深
  drainMin: number | null       // 降雨終了から排水完了まで（null = 計算期間内に終わらない）
  warnings: string[]
}

export function onsiteMissing(input: OnsiteInput): string[] {
  const catchment = Object.values(input.catchment).reduce((s, a) => s + a, 0)
  return [
    catchment <= 0 && '集水面積', input.storageAreaM2 <= 0 && '貯留面積', input.maxDepthM <= 0 && '最大貯留水深',
  ].filter((s): s is string => Boolean(s))
}

export function calcOnsite(p: {
  input: OnsiteInput; areaHa: number; runoff: number
  rain: number[]; tc: number; inflow: number[]
  specificDischarge: number     // 調整池の許容放流比流量 (m³/s/ha)
}): OnsiteResult {
  const { input, rain, tc, inflow, areaHa } = p
  const { storageAreaM2, maxDepthM, gutterDepthM } = input
  const allowableM3s = input.allowableM3s || p.specificDischarge * areaHa
  const peakInflowM3s = Math.max(...inflow)

  // 側溝にたまる量は見込まない（貯留は水位が地盤面を超えてから始まる）
  const volumeAt = (h: number) => storageAreaM2 * Math.max(0, h - gutterDepthM)
  const route = (orifice: RectOrifice, untilPeak = false) =>
    routeStorage({ rain, tc, inflow, volumeAt, orifice, untilPeak, fullDepthM: gutterDepthM + maxDepthM })
  const square = (m: number): RectOrifice => ({ widthM: m, heightM: m, count: 1, coeff: ORIFICE_COEFF })
  const autoSized = input.orificeM <= 0
  const sized = autoSized ? sizeSquareOrifice((o) => route(o, true), allowableM3s, 1, ORIFICE_COEFF).widthM : input.orificeM
  const orifice = square(autoSized ? Math.max(MIN_ORIFICE_M, sized) : sized)
  const routing = route(orifice)

  const rainEnd = rain.length * tc
  const empty = routing.rows.find((r) => r.t >= rainEnd && r.volumeM3 <= 1e-6)
  const depthM = Math.max(0, routing.maxDepthM - gutterDepthM)

  const warnings: string[] = []
  if (storageAreaM2 > areaHa * 10000 + 0.5) warnings.push('オンサイト貯留施設の貯留面積が集水面積を超えています。')
  if (maxDepthM > PARKING_DEPTH_LIMIT_M + 1e-9) {
    warnings.push('オンサイト貯留施設の最大貯留水深が 0.3 m を超えています。駐車場は 0.3 m までとし、他の場所も利用者の安全を確認してください。')
  }
  if (routing.maxOverflowM3s > 0) {
    warnings.push(`オンサイト貯留施設は計画降雨の途中で満水になります（貯留可能容量 ${Math.floor(storageAreaM2 * maxDepthM).toLocaleString()} m³）。あふれた分は調整池に流入するものとして計算しています。`)
  }
  if (orifice.widthM < MIN_ORIFICE_M - 1e-9) warnings.push('オンサイト貯留施設のオリフィスが標準の最小寸法（5 cm 角）より小さくなっています。')
  if (routing.maxOutflowM3s > allowableM3s + 1e-9) {
    warnings.push(`オンサイト貯留施設の最大放流量 ${routing.maxOutflowM3s.toFixed(3)} m³/s が、施設の許容放流量 ${allowableM3s.toFixed(3)} m³/s を超えています。${autoSized ? 'オリフィスを標準の最小寸法（5 cm 角）としたためです。' : ''}`)
  }
  if (routing.maxVolumeM3 <= 0) warnings.push('オンサイト貯留施設に貯留が生じていません。集水面積と許容放流量を確認してください。')

  return {
    areaHa, runoff: p.runoff, storageAreaM2, maxDepthM, gutterDepthM, capacityM3: storageAreaM2 * maxDepthM,
    allowableM3s, allowableAuto: input.allowableM3s <= 0, orifice, autoSized, peakInflowM3s, routing,
    storageM3: Math.ceil(routing.maxVolumeM3 - 1e-6), depthM,
    drainMin: empty ? empty.t - rainEnd : null, warnings,
  }
}
