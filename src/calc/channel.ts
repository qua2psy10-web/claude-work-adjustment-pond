// 下流水路の流下能力と比流量
//
// 出典: 栃木県「林地開発許可申請の手引」（令和8年10月）第7章 3(2)・(3)
// - 下流の排水能力の変更地点（3箇所以上）ごとに、断面と勾配を測定し、マニング式で流下能力と比流量を求める
// - 比流量が最小の地点と、流末の放流河川の比流量を比べ、許容放流量を求める比流量を決める
// 算定水深は、参考様式3（開発行為チェックリスト）の「8割・その他」による

export type ChannelShape = 'open' | 'pipe' | 'other'
export const CHANNEL_SHAPE_LABELS: Record<ChannelShape, string> = {
  open: '矩形・台形の水路', pipe: '円形管', other: 'その他（断面積と潤辺を入力）',
}
export const MAX_CHANNELS = 8
export const MIN_CHANNELS = 3      // 手引が求める調査地点の数
export const DEFAULT_DEPTH_PERCENT = 80

export interface ChannelInput {
  name: string
  shape: ChannelShape
  widthM: number                   // 底幅、円形管では内径
  heightM: number                  // 水路の高さ
  slopeRatio: number               // 側壁の勾配 1:n（0 = 矩形）
  depthPercent: number             // 算定水深の、高さ（内径）に対する割合
  areaM2: number                   // その他の断面の流水断面積と潤辺
  perimeterM: number
  slopeInv: number                 // 水路の勾配 1/n の n
  roughness: number
  basinHa: number                  // 地点の集水区域面積 A'
}

export const newChannel = (): ChannelInput => ({
  name: '', shape: 'open', widthM: 0, heightM: 0, slopeRatio: 0, depthPercent: DEFAULT_DEPTH_PERCENT,
  areaM2: 0, perimeterM: 0, slopeInv: 0, roughness: 0, basinHa: 0,
})

export interface ChannelResult {
  input: ChannelInput
  name: string
  depthM: number | null            // その他の断面では null
  areaM2: number
  perimeterM: number
  radiusM: number
  velocityMs: number
  capacityM3s: number
  specific: number                 // 比流量 (m³/s/km²)
}

export interface ChannelSurvey {
  points: ChannelResult[]
  riverSpecific: number            // 流末の放流河川の比流量（0 = 未入力）
  governing: ChannelResult | null  // 比流量が最小の地点。放流河川の比流量のほうが小さければ null
  specific: number                 // 許容放流量を求める比流量
}

// 算定水深のときの流水断面積と潤辺
export function wettedSection(c: ChannelInput): { depthM: number | null; areaM2: number; perimeterM: number } {
  if (c.shape === 'other') return { depthM: null, areaM2: c.areaM2, perimeterM: c.perimeterM }
  const ratio = c.depthPercent / 100
  if (c.shape === 'pipe') {
    const theta = 2 * Math.acos(1 - 2 * ratio)      // 水面が管の中心となす角
    return { depthM: c.widthM * ratio, areaM2: (c.widthM ** 2 / 8) * (theta - Math.sin(theta)), perimeterM: (c.widthM * theta) / 2 }
  }
  const h = c.heightM * ratio
  return { depthM: h, areaM2: (c.widthM + c.slopeRatio * h) * h, perimeterM: c.widthM + 2 * h * Math.hypot(1, c.slopeRatio) }
}

export const channelName = (c: ChannelInput, i: number) => c.name.trim() || `水路${i + 1}`

function channelError(c: ChannelInput, basinAreaHa: number): string | null {
  const missing = [
    ...(c.shape === 'other' ? [!(c.areaM2 > 0) && '流水断面積', !(c.perimeterM > 0) && '潤辺']
      : c.shape === 'pipe' ? [!(c.widthM > 0) && '内径']
      : [!(c.widthM > 0 || c.slopeRatio > 0) && '底幅', !(c.heightM > 0) && '高さ']),
    c.shape !== 'other' && !(c.depthPercent > 0) && '算定水深',
    !(c.slopeInv > 0) && '水路の勾配', !(c.roughness > 0) && '粗度係数', !(c.basinHa > 0) && '集水区域面積',
  ].filter(Boolean)
  if (missing.length > 0) return `${missing.join('・')}を入力してください。`
  if (c.shape !== 'other' && c.depthPercent > 100) return '算定水深は 100% 以下で入力してください。'
  if (c.roughness >= 1) return '粗度係数は 1 未満で入力してください。'
  if (c.basinHa < basinAreaHa - 0.0005) return '集水区域面積が調整池の流域面積より小さくなっています。調整池の流域を含む面積を入力してください。'
  return null
}

export function calcChannels(inputs: ChannelInput[], riverSpecific: number, basinAreaHa: number): { survey: ChannelSurvey | null; errors: string[] } {
  const errors = inputs.flatMap((c, i) => {
    const e = channelError(c, basinAreaHa)
    return e === null ? [] : [`下流水路の流下能力 ${channelName(c, i)}: ${e}`]
  })
  if (errors.length > 0 || (inputs.length === 0 && !(riverSpecific > 0))) return { survey: null, errors }
  const points = inputs.map((input, i): ChannelResult => {
    const { depthM, areaM2, perimeterM } = wettedSection(input)
    const radiusM = areaM2 / perimeterM
    const velocityMs = (Math.pow(radiusM, 2 / 3) * Math.sqrt(1 / input.slopeInv)) / input.roughness
    const capacityM3s = areaM2 * velocityMs
    return { input, name: channelName(input, i), depthM, areaM2, perimeterM, radiusM, velocityMs, capacityM3s, specific: (capacityM3s / input.basinHa) * 100 }
  })
  const min = points.length > 0 ? points.reduce((m, p) => (p.specific < m.specific ? p : m)) : null
  const governing = min && !(riverSpecific > 0 && riverSpecific < min.specific) ? min : null
  return { survey: { points, riverSpecific, governing, specific: governing?.specific ?? riverSpecific }, errors: [] }
}
