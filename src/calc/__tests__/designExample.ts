// 千葉県 手引の解説 計算例-1 の水位容量曲線。
// 図-10 には 4m・6m の点もあるが、表-10・表-11 の水深と容量の関係はそれらを使わず直線で結んだ値になっている
const NODES: [number, number][] = [[0, 0], [1, 1193], [2, 2772], [3, 4736.5], [5, 9822.5], [7, 16451]]

export function exampleVolumeAt(h: number): number {
  const i = Math.max(1, NODES.findIndex(([x]) => x >= h))
  const [a, b] = h > 7 ? [NODES[4], NODES[5]] : [NODES[i - 1], NODES[i]]
  return a[1] + ((b[1] - a[1]) * (h - a[0])) / (b[0] - a[0])
}
