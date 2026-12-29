import { largestSize, rectOrificeDischarge } from './routing'

// 調整池のオリフィス（矩形・円形、複数段）
//   矩形: 千葉県「手引の解説」（5-8）式
//   円形: 手引に規定がないため、（5-8）式の考え方を円に当てはめる
//     H ≦ 1.2D        堰の式 Q = 1.8・b・H^1.5 を微小な高さごとの流れに分け、円の幅 b(z) で積分する
//     1.2D ＜ H ＜ 1.8D  両端の値を直線で結ぶ
//     H ≧ 1.8D        Q = C・A・√(2g(H − D/2))
//   複数段: 各段の敷高からの水深で求めた放流量を合計する

const GRAVITY = 9.81
const WEIR_COEFF = 1.8
export const MAX_UPPER_ORIFICES = 3
export const MAX_ORIFICE_M = 3
export const MIN_ORIFICE_M = 0.05         // 標準の最小口径 縦横 5cm（手引の解説 6-3 オンサイト貯留施設の規定を準用）

export type OrificeShape = 'rect' | 'circle'
export const ORIFICE_SHAPE_LABELS: Record<OrificeShape, string> = { rect: '矩形', circle: '円形' }

// 2段目より上のオリフィスの入力
export interface UpperOrificeInput {
  shape: OrificeShape
  sillM: number                   // 敷高（池底から）
  widthM: number
  heightM: number
  diameterM: number
  count: number
  coeff: number                   // 0 = 標準値
}

export const newUpperOrifice = (): UpperOrificeInput =>
  ({ shape: 'rect', sillM: 0, widthM: 0, heightM: 0, diameterM: 0, count: 1, coeff: 0.6 })

export interface PondOrifice {
  stage: number                   // 入力欄の段の番号（1 = 最下段）
  shape: OrificeShape
  widthM: number                  // 円形は内径
  heightM: number                 // 円形は内径
  count: number
  coeff: number
  sillM: number                   // 敷高（池底から）
}

// 円形の堰の流量を 1.8・D^2.5 で割った値。x = H/D について表にしておく
const TABLE_MAX = 1.2, TABLE_N = 600
const circleWeirTable = Array.from({ length: TABLE_N + 1 }, (_, i) => {
  const x = (i / TABLE_N) * TABLE_MAX, top = Math.min(x, 1), n = 400
  let sum = 0
  for (let k = 0; k < n; k++) {
    // z = top・(3s² − 2s³) と置き、両端で変化の大きい被積分関数をならす
    const s = (k + 0.5) / n, z = top * s * s * (3 - 2 * s)
    sum += 2 * Math.sqrt(Math.max(0, z * (1 - z))) * Math.sqrt(Math.max(0, x - z)) * top * 6 * s * (1 - s)
  }
  return (1.5 * sum) / n
})

export function circleOrificeDischarge(d: number, count: number, coeff: number, h: number): number {
  if (h <= 0 || d <= 0) return 0
  const weir = (x: number) => {
    const p = Math.min(TABLE_N, (x / TABLE_MAX) * TABLE_N), i = Math.min(TABLE_N - 1, Math.floor(p))
    return WEIR_COEFF * Math.pow(d, 2.5) * (circleWeirTable[i] + (circleWeirTable[i + 1] - circleWeirTable[i]) * (p - i))
  }
  const orifice = (x: number) => coeff * ((Math.PI * d * d) / 4) * Math.sqrt(2 * GRAVITY * (x - d / 2))
  const lo = TABLE_MAX * d, hi = 1.8 * d
  const q = h <= lo ? weir(h / d)
    : h >= hi ? orifice(h)
    : weir(TABLE_MAX) + ((orifice(hi) - weir(TABLE_MAX)) * (h - lo)) / (hi - lo)
  return q * count
}

const FIELDS = 9
// 貯留追跡で何度も呼ぶための、水位（池底から）→ 合計放流量の関数。寸法で決まる係数を先に求めておく。値は totalDischarge と同じ
export function dischargeFn(orifices: PondOrifice[]): (levelM: number) => number {
  const open = orifices.filter((o) => o.widthM > 0 && o.heightM > 0)
  const k = new Float64Array(open.length * FIELDS)
  open.forEach((o, i) => {
    const circle = o.shape === 'circle', d = o.heightM
    const lo = 1.2 * d, hi = 1.8 * d
    const area = circle ? (Math.PI * d * d) / 4 : o.widthM * d
    const pipe = o.count * o.coeff * area * Math.sqrt(2 * GRAVITY)
    const weir = o.count * WEIR_COEFF * (circle ? Math.pow(d, 2.5) : o.widthM)
    const atLo = circle ? weir * circleWeirTable[TABLE_N] : weir * lo * Math.sqrt(lo)
    k.set([o.sillM, lo, hi, d / 2, weir, pipe, atLo, (pipe * Math.sqrt(hi - d / 2) - atLo) / (hi - lo),
      circle ? TABLE_N / (TABLE_MAX * d) : 0], i * FIELDS)
  })
  return (levelM) => {
    let sum = 0
    for (let i = 0; i < k.length; i += FIELDS) {
      const h = levelM - k[i]
      if (h <= 0) continue
      if (h >= k[i + 2]) sum += k[i + 5] * Math.sqrt(h - k[i + 3])
      else if (h > k[i + 1]) sum += k[i + 6] + k[i + 7] * (h - k[i + 1])
      else if (k[i + 8] === 0) sum += k[i + 4] * h * Math.sqrt(h)
      else {
        const p = Math.min(TABLE_N, h * k[i + 8]), j = Math.min(TABLE_N - 1, Math.floor(p))
        sum += k[i + 4] * (circleWeirTable[j] + (circleWeirTable[j + 1] - circleWeirTable[j]) * (p - j))
      }
    }
    return sum
  }
}

// 茨城県の第10条で、上段（2段目）の空欄を自動で決めるときの寸法 (m)。すべての確率年で許容放流量以下となる最大のもの
// 標準の最小寸法に満たないときは 0（上段を設けない）
export function sizeUpperOrifice(cases: number, ratioOf: (k: number, sizeM: number) => number): number {
  const size = largestSize(MAX_ORIFICE_M * 1000, 500, (mm) => {
    let worst = 0
    for (let k = 0; k < cases && worst <= 1; k++) worst = Math.max(worst, ratioOf(k, mm / 1000))
    return worst
  }) / 1000
  return size < MIN_ORIFICE_M - 1e-9 ? 0 : size
}

// 池底からの水位 levelM のときの放流量
export function stageDischarge(o: PondOrifice, levelM: number): number {
  const h = levelM - o.sillM
  return o.shape === 'circle' ? circleOrificeDischarge(o.widthM, o.count, o.coeff, h) : rectOrificeDischarge(o, h)
}

export function totalDischarge(orifices: PondOrifice[], levelM: number): number {
  let sum = 0
  for (const o of orifices) sum += stageDischarge(o, levelM)
  return sum
}

export const orificeSize = (o: PondOrifice) =>
  o.shape === 'circle' ? `φ${o.widthM.toFixed(3)}` : `${o.widthM.toFixed(3)} × ${o.heightM.toFixed(3)}`

const countOf = (n: number) => Math.max(1, Math.round(n))

// 2段目以上の入力を計算用の値にする。寸法のない段は見込まない
export function resolveUpperOrifices(inputs: UpperOrificeInput[], bedM: number, defaultCoeff: number): {
  orifices: PondOrifice[]; warnings: string[]
} {
  const orifices: PondOrifice[] = [], warnings: string[] = []
  inputs.forEach((u, i) => {
    const stage = i + 2, circle = u.shape === 'circle'
    const widthM = circle ? u.diameterM : u.widthM, heightM = circle ? u.diameterM : u.heightM
    if (widthM <= 0 || heightM <= 0 || u.sillM <= 0) {
      warnings.push(`オリフィス${stage}段目は、敷高か寸法が未入力のため見込んでいません。`)
      return
    }
    if (u.sillM < bedM - 1e-9) {
      warnings.push(`オリフィス${stage}段目の敷高（${u.sillM.toFixed(2)} m）が設計堆砂面より低いため、堆砂面（${bedM.toFixed(2)} m）を敷高として計算しています。`)
    }
    orifices.push({
      stage, shape: u.shape, widthM, heightM, count: countOf(u.count), coeff: u.coeff || defaultCoeff,
      sillM: Math.max(u.sillM, bedM),
    })
  })
  return { orifices, warnings }
}

// 1段目の寸法（正方形の一辺または内径）を 1mm 単位で決める。最大放流量が許容放流量以下となる大きいもの。
//   確率年ごとに判定するときは、すべて（cases 通り）を満たす寸法とする。ratioOf は k 番目の 最大放流量 / 許容放流量
//   1段だけなら寸法と最大放流量の大小が一致するので、二分法で求める。
//   上段があると、1段目を小さくしすぎた場合も水位が上がって上段の放流量が増える。
//   そこで1段だけの場合の寸法の1.5倍から順に小さくし、合計が許容放流量以下になる最初の寸法を採る。
export function sizeLowestOrifice(p: {
  ratioOf: (k: number, sizeM: number, withUpper: boolean) => number
  cases: number; hasUpper: boolean
  guessMm: number                 // 探し始めの寸法
}): number {
  const cache = new Map<string, number>()
  const ratio = (k: number, mm: number, withUpper: boolean) => {
    const key = `${k},${mm},${withUpper}`
    const known = cache.get(key) ?? p.ratioOf(k, mm / 1000, withUpper)
    cache.set(key, known)
    return known
  }
  // 直前に超過したものから調べ、1つでも超えたら打ち切る
  const order = Array.from({ length: p.cases }, (_, k) => k)
  const fits = (mm: number) => {
    const failed = order.findIndex((k) => ratio(k, mm, true) > 1)
    if (failed > 0) order.unshift(...order.splice(failed, 1))
    return failed < 0
  }
  const bisect = (from: number, to: number) => {
    let lo = from, hi = to
    while (hi - lo > 1) {
      const mm = Math.floor((lo + hi) / 2)
      if (fits(mm)) lo = mm; else hi = mm
    }
    return lo
  }
  const alone = largestSize(MAX_ORIFICE_M * 1000, p.guessMm, (mm) => {
    // 1つでも超えたら、その値で次の寸法を決める
    let worst = 0
    for (const k of order) {
      worst = Math.max(worst, ratio(k, mm, false))
      if (worst > 1) break
    }
    return worst
  })
  if (!p.hasUpper || alone <= 0) return alone / 1000

  const step = Math.max(1, Math.ceil(alone / 20))
  const sizes = (from: number, to: number, by: number) =>
    Array.from({ length: Math.max(0, Math.floor((from - Math.max(1, to)) / by) + 1) }, (_, i) => from - i * by)
  const scan = (list: number[], by: number): number | null => {
    const mm = list.find((x) => fits(x))
    return mm === undefined ? null : mm === list[0] ? mm : bisect(mm, mm + by)
  }
  const least = (list: number[]) => {
    const worst = list.map((mm) => Math.max(...order.map((k) => ratio(k, mm, true))))
    return list[worst.indexOf(Math.min(...worst))]
  }
  const coarse = sizes(Math.ceil(alone * 1.5), 1, step)
  const found = scan(coarse, step)
  if (found !== null) return found / 1000
  // 見つからなければ、超過が最も小さい寸法の前後を細かく調べる。それでも超えるときは、超過が最も小さいものとする
  const near = least(coarse), by = Math.max(1, Math.ceil(step / 8))
  const fine = sizes(near + step - 1, near - step + 1, by)
  return (scan(fine, by) ?? least([near, ...fine])) / 1000
}
