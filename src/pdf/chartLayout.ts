// グラフの目盛とラベル位置の計算

// データ最大値から切りのよい軸最大値と目盛間隔を求める
export function niceScale(maxV: number, ticks = 4): { max: number; step: number } {
  if (maxV <= 0) return { max: 1, step: 0.25 }
  const raw = maxV / ticks
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const m = raw / pow
  const stepM = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10
  const step = stepM * pow
  return { max: Math.ceil(maxV / step - 1e-9) * step, step }
}

export function ticksOf({ max, step }: { max: number; step: number }): number[] {
  return Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step)
}

// 上から下へ並ぶラベルの位置を、間隔が gap 以上、bottom 以下になるようにずらす（入力と同じ順で返す）
export function spreadLabels(ys: number[], gap: number, bottom: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b])
  const out = [...ys]
  order.forEach((i, k) => { if (k > 0) out[i] = Math.max(out[i], out[order[k - 1]] + gap) })
  let limit = bottom
  for (const i of [...order].reverse()) {
    out[i] = Math.min(out[i], limit)
    limit = out[i] - gap
  }
  return out
}
