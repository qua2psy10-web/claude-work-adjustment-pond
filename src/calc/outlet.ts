// 放流管の口径
// 出典: 茨城県「大規模宅地開発に伴う調整池技術基準及び解説」第23条の解説(7)（3.11 式）、
//       千葉県「宅地開発等に伴う雨水排水・貯留浸透計画策定の手引の解説」6-3(3)②（6-2 式）、6-4(2)⑦イ・①エ、計算例-1「5.(4) 放流管の口径」

export interface OutletInput {
  slopeInv: number          // 管の勾配 1/n の n（0 = 未入力。放流管を計算しない）
  roughness: number         // 粗度係数（0 = 標準値）
  lengthM: number           // 管長（0 = 未入力。管長で最小管径が変わる県だけで使う）
  diameterMm: number        // 採用する内径（0 = 必要な内径以上の最小の呼び径）
  shaftSpillway: boolean    // 立坑型洪水吐きの流量も流す
}

export const ROUGHNESS_DEFAULT = 0.015
export const MAX_AREA_RATIO = 0.75      // 流水断面積 / 管の断面積
const FLOW_COEFF = 0.262                // 流水断面積が全断面の 3/4 のときの係数

// ヒューム管の呼び径（mm）
export const NOMINAL_DIAMETERS = [
  150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1350, 1500, 1650, 1800,
  2000, 2200, 2400, 2600, 2800, 3000,
]

export const defaultOutletInput = (): OutletInput => ({ slopeInv: 0, roughness: 0, lengthM: 0, diameterMm: 0, shaftSpillway: false })

export interface OutletResult {
  baseFlowM3s: number           // 許容放流量（オリフィスの最大放流量の方が大きければその値）
  spillwayFlowM3s: number       // 立坑型洪水吐きの設計流量（見込まない場合は 0）
  flowM3s: number
  slopeInv: number
  roughness: number
  requiredM: number
  minDiameterMm: number         // 維持管理のための最小管径（0 = 規定なし）
  airPipeMm: number             // 給気管の標準管径
  diameterMm: number
  autoSized: boolean
  flow: PipeFlow | null         // null = 自由水面を保って流せない
  ok: boolean
}

export interface PipeFlow { depthM: number; depthRatio: number; areaRatio: number; velocityMs: number }

// 流水断面積が全断面の 3/4 となる内径（6-2 式）
export const requiredDiameter = (q: number, slopeInv: number, n: number) =>
  Math.pow((n * q) / (FLOW_COEFF * Math.sqrt(1 / slopeInv)), 3 / 8)

// 円形管の等流（マニング式）。theta は水面を見込む中心角
function uniformFlow(theta: number, d: number, slopeInv: number, n: number) {
  const area = (d * d * (theta - Math.sin(theta))) / 8
  const radius = area / ((d * theta) / 2)
  const velocityMs = (Math.pow(radius, 2 / 3) * Math.sqrt(1 / slopeInv)) / n
  return { area, velocityMs, q: area * velocityMs }
}

export function pipeFlow(q: number, d: number, slopeInv: number, n: number): PipeFlow | null {
  let lo = 1e-6, hi = 2 * Math.acos(1 - 2 * 0.938)      // 流量が最大となる水深まで
  if (uniformFlow(hi, d, slopeInv, n).q < q) return null
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2
    if (uniformFlow(m, d, slopeInv, n).q < q) lo = m; else hi = m
  }
  const { area, velocityMs } = uniformFlow(hi, d, slopeInv, n)
  const depthRatio = (1 - Math.cos(hi / 2)) / 2
  return { depthM: depthRatio * d, depthRatio, areaRatio: area / ((Math.PI * d * d) / 4), velocityMs }
}

export function calcOutlet(p: {
  input: OutletInput
  allowableM3s: number
  dischargeM3s: number              // 放流施設の最大放流量
  controlled: boolean               // 洪水調節をしている（false = 流入量がそのまま流れる）
  spillwayFlowM3s: number | null    // 余水吐の設計流量（余水吐がなければ null）
  minDiameterMm?: number
  airPipeMm?: number
}): OutletResult | null {
  const { slopeInv, diameterMm } = p.input
  const baseFlowM3s = p.controlled ? Math.max(p.allowableM3s, p.dischargeM3s) : p.dischargeM3s
  if (slopeInv <= 0 || baseFlowM3s <= 0) return null

  const roughness = p.input.roughness || ROUGHNESS_DEFAULT
  const spillwayFlowM3s = p.input.shaftSpillway ? p.spillwayFlowM3s ?? 0 : 0
  const flowM3s = baseFlowM3s + spillwayFlowM3s
  const requiredM = requiredDiameter(flowM3s, slopeInv, roughness)
  const minDiameterMm = p.minDiameterMm ?? 0
  const nominal = NOMINAL_DIAMETERS.find((d) => d >= minDiameterMm && d / 1000 >= requiredM - 1e-9) ?? Math.ceil(requiredM * 10 - 1e-9) * 100
  const adopted = diameterMm || nominal
  return {
    baseFlowM3s, spillwayFlowM3s, flowM3s, slopeInv, roughness, requiredM, minDiameterMm, airPipeMm: p.airPipeMm ?? 100,
    diameterMm: adopted, autoSized: diameterMm <= 0,
    flow: pipeFlow(flowM3s, adopted / 1000, slopeInv, roughness),
    ok: adopted >= minDiameterMm && adopted / 1000 >= requiredM - 1e-9,
  }
}
