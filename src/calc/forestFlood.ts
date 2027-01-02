import type { RainfallCoefficients } from '../standards/rainfall'
import { calcPeakFlow, calcRainfallIntensity, MAX_DURATION_MIN } from './hydrology'
import { releaseCondition, type ReleaseCondition } from './releaseCheck'

// 林地開発許可「水害の防止」（森林法第10条の2第2項第1号の2）
// 計画確率年（30年。協議により50年）と、下流の地点が安全に流下できる n 年確率の両方で、許容放流量以下に調節する
//
// 出典
// - 千葉県「林地開発許可審査基準」第2章 第3 及び（参考2）
// - 茨城県「林地開発許可申請の手引き」（令和5年4月）3 解説 1(1)
// - 栃木県「林地開発許可申請の手引」（令和8年10月）第7章 1
// - 林野庁「洪水調節池等の設置に係る計画例」1～4

export const MAX_FLOOD_POINTS = 3
const MIN_INCREASE = 0.01          // 対象とするピーク流量の増加率（原則 1% 以上）

export interface FloodPointInput {
  name: string
  areaHa: number                   // 地点の集水面積
  runoffC: number                  // 地点の集水区域の開発前流出係数
  concentrationTimeMin: number     // 地点の洪水到達時間
  capacityM3s: number              // 安全に流下できるピーク流量（0 = 未入力）
  returnPeriodYears: number        // n 年（0 = 流下能力から自動で決める）
  required: boolean                // 河川等の管理者が必要と判断した地点
}

export const newFloodPoint = (): FloodPointInput => ({
  name: '', areaHa: 0, runoffC: 0, concentrationTimeMin: 0, capacityM3s: 0, returnPeriodYears: 0, required: false,
})

// selected = 影響を最も強く受ける地点(j)、weaker = 流下能力が著しく小さい地点(k)、required = 管理者の判断、
// other = 対象だが選定しない、capable = 流下できる、minor = 増加率 1% 未満
export type FloodPointStatus = 'selected' | 'weaker' | 'required' | 'other' | 'capable' | 'minor'

export interface FloodPointResult {
  input: FloodPointInput
  name: string
  peakBeforeM3s: number            // 計画確率年の開発前ピーク流量 Q0
  peakAfterM3s: number             // 計画確率年の開発中・後の無調節のピーク流量 Q'
  increase: number                 // ピーク流量の増加率
  planAllowableM3s: number         // 計画確率年の調節池からの放流量 q
  returnPeriodYears: number        // n 年（計画確率年と同じなら n 年の条件は加わらない）
  belowTable: boolean              // 流下能力が、式のある最短の確率年のピーク流量に満たない
  periodPeakM3s: number            // n 年確率の開発前ピーク流量。belowTable では流下能力
  periodAllowableM3s: number       // n 年確率の調節池からの放流量
  status: FloodPointStatus
}

export interface FloodResult {
  points: FloodPointResult[]
  conditions: ReleaseCondition[]     // 確率年の長い順。先頭は計画確率年
}

export const isSelected = (p: FloodPointResult) => ['selected', 'weaker', 'required'].includes(p.status)

interface Basin { areaHa: number; runoffBefore: number; runoffDesign: number; concentrationTimeMin: number }

export function calcFloodPoints(
  inputs: FloodPointInput[], basin: Basin, rainfall: Record<number, RainfallCoefficients>, planYears: number,
): { points: FloodPointResult[]; warnings: string[] } {
  const warnings: string[] = []
  const shorter = Object.keys(rainfall).map(Number).filter((y) => y < planYears).sort((a, b) => b - a)
  const shortest = shorter[shorter.length - 1]

  const points = inputs.flatMap((input, i): FloodPointResult[] => {
    const name = input.name.trim() || `地点${i + 1}`
    const { areaHa, runoffC, concentrationTimeMin: tc, capacityM3s, returnPeriodYears: chosen } = input
    const missing = [
      !(areaHa > 0) && '集水面積', !(runoffC > 0) && '開発前流出係数', !(tc > 0) && '洪水到達時間',
      !(capacityM3s > 0) && !(chosen > 0) && '流下能力（または確率年）',
    ].filter(Boolean)
    const skip = (reason: string) => { warnings.push(`${name}: ${reason}ため、水害の防止の判定に含めていません。`); return [] }
    if (missing.length > 0) return skip(`${missing.join('・')}が未入力の`)
    if (runoffC > 1) return skip('開発前流出係数が 1.0 を超える')
    if (tc > MAX_DURATION_MIN) return skip('洪水到達時間が 1440 分を超える')
    if (areaHa < basin.areaHa - 0.0005) return skip('集水面積が調節池の集水区域より小さい')
    if (chosen > planYears || (chosen > 0 && !rainfall[chosen])) return skip(`確率年 1/${chosen} 年が計画確率年より長い、または降雨強度式がない`)

    const peakAt = (years: number) => calcPeakFlow(runoffC, calcRainfallIntensity(tc, rainfall[years]), areaHa)
    const share = (q: number) => (q * basin.areaHa * basin.runoffBefore) / (areaHa * runoffC)
    const peakBefore = peakAt(planYears)
    const increase = (basin.areaHa * (basin.runoffDesign - basin.runoffBefore)) / (areaHa * runoffC)
    const peakAfter = peakBefore * (1 + increase)

    // 流下能力の範囲で流下できる、最も長い確率年
    const passes = [planYears, ...shorter].find((y) => peakAt(y) <= capacityM3s + 1e-9)
    const belowTable = chosen === 0 && passes === undefined
    const years = chosen > 0 ? chosen : passes ?? shortest
    // 短い確率年の式がない場合は、最短の確率年の降雨を流下能力の按分値まで絞る（安全側）
    const periodPeak = belowTable ? capacityM3s : peakAt(years)
    if (chosen > 0 && capacityM3s > 0 && peakAt(chosen) > capacityM3s + 1e-9) {
      warnings.push(`${name}: 選んだ 1/${chosen} 年確率の開発前ピーク流量 ${peakAt(chosen).toFixed(3)} m³/s が、流下能力 ${capacityM3s.toFixed(3)} m³/s を超えています。`)
    }
    if (belowTable) {
      warnings.push(`${name}: 流下能力が 1/${shortest} 年確率の開発前ピーク流量を下回ります。より短い確率年の降雨強度式が県の資料にないため、1/${shortest} 年確率の降雨を流下能力の按分値まで調節する条件（安全側）としています。`)
    }
    return [{
      input, name, peakBeforeM3s: peakBefore, peakAfterM3s: peakAfter, increase,
      planAllowableM3s: share(peakBefore), returnPeriodYears: years, belowTable,
      periodPeakM3s: periodPeak, periodAllowableM3s: share(periodPeak),
      status: input.required ? 'required'
        : capacityM3s > 0 && peakAfter <= capacityM3s + 1e-9 ? 'capable'
        : increase < MIN_INCREASE - 1e-9 ? 'minor' : 'other',
    }]
  })

  // 放流量が最小の地点(j)と、それより短い確率年までしか流下できない地点(k)を選ぶ
  const targets = points.filter((p) => p.status === 'other' || p.status === 'required')
  if (targets.length > 0) {
    // 到達時間が同じ地点は放流量が同じ値になる。入力の順番や計算の端数で結果が変わらないよう、
    // 同じ値のときは条件の緩いほうを j とし、厳しいほうは k として両方の条件を課す
    const rank = (p: FloodPointResult) => (p.belowTable ? 0 : p.returnPeriodYears)
    const less = (a: number, b: number) => a < b * (1 - 1e-9)
    const stricter = (a: FloodPointResult, b: FloodPointResult) => rank(a) < rank(b)
      || (a.belowTable && b.belowTable && less(a.periodAllowableM3s, b.periodAllowableM3s))
    const j = targets.reduce((m, p) => (less(p.planAllowableM3s, m.planAllowableM3s)
      || (!less(m.planAllowableM3s, p.planAllowableM3s) && stricter(m, p)) ? p : m))
    for (const p of targets) if (p !== j && p.status === 'other' && stricter(p, j)) p.status = 'weaker'
    j.status = 'selected'
  }
  return { points, warnings }
}

// 選定した地点の n 年確率の条件。同じ確率年は小さい許容放流量にまとめる
export function floodConditions(
  points: FloodPointResult[], basin: Basin, rainfall: Record<number, RainfallCoefficients>,
  plan: { returnPeriodYears: number; allowableM3s: number; basis: string },
): ReleaseCondition[] {
  const byYears = new Map<number, { q: number; basis: string }>()
  for (const p of points.filter(isSelected)) {
    if (p.returnPeriodYears >= plan.returnPeriodYears) continue
    const now = byYears.get(p.returnPeriodYears)
    if (!now || p.periodAllowableM3s < now.q) byYears.set(p.returnPeriodYears, { q: p.periodAllowableM3s, basis: p.name })
  }
  const list = [
    { years: plan.returnPeriodYears, q: plan.allowableM3s, basis: plan.basis },
    ...[...byYears].sort((a, b) => b[0] - a[0]).map(([years, x]) => ({ years, ...x })),
  ]
  return list.map(({ years, q, basis }) =>
    releaseCondition(basin, { returnPeriodYears: years, coeff: rainfall[years], allowableM3s: q, basis }))
}
