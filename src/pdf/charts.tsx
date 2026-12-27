import { Svg, G, Line, Polyline, Circle, Rect, Text as SvgText } from '@react-pdf/renderer'
import type { PoolShape } from '../types'
import { niceScale, spreadLabels, ticksOf } from './chartLayout'

const FONT = 'NotoSansJP'
const AXIS_FONT = { fontFamily: FONT, fontSize: 6.5 }
const LABEL_FONT = { fontFamily: FONT, fontSize: 7 }

export interface ChartSeries {
  label: string
  points: { x: number; y: number }[]
  dashed?: boolean
}

interface XYChartProps {
  width?: number
  height?: number
  xMax: number
  xStep: number
  xLabel: string
  yLabel: string
  yFmt?: (v: number) => string
  series: ChartSeries[]
  marker?: { x: number; y: number; label: string }
  legendPos?: 'tr' | 'tl'
}

// 汎用折れ線グラフ（モノクロ・黒罫線、FORUM8出力例の図表風）
export function XYChart({
  width = 470, height = 230, xMax, xStep, xLabel, yLabel,
  yFmt = (v) => String(v), series, marker, legendPos = 'tr',
}: XYChartProps) {
  const mL = 56, mR = 14, mT = 18, mB = 30
  const pw = width - mL - mR
  const ph = height - mT - mB
  const dataMax = Math.max(
    ...series.flatMap((s) => s.points.map((p) => p.y)),
    marker?.y ?? 0,
    1e-9,
  )
  const { max: yMax, step: yStep } = niceScale(dataMax)
  const sx = (x: number) => mL + (x / xMax) * pw
  const sy = (y: number) => mT + ph - (y / yMax) * ph

  const xTicks: number[] = []
  for (let x = 0; x <= xMax + 1e-9; x += xStep) xTicks.push(x)
  const yTicks: number[] = []
  for (let y = 0; y <= yMax + yStep * 0.01; y += yStep) yTicks.push(y)

  const legendX = legendPos === 'tr' ? mL + pw - 110 : mL + 10

  return (
    <Svg width={width} height={height}>
      {/* 横罫線（グリッド）と外枠 */}
      {yTicks.map((y) => (
        <Line
          key={`gy${y}`}
          x1={sx(0)} y1={sy(y)} x2={sx(xMax)} y2={sy(y)}
          stroke="#000" strokeWidth={y === 0 ? 0.8 : 0.3}
          strokeDasharray={y === 0 ? undefined : '1.5,2'}
        />
      ))}
      {xTicks.map((x) => (
        <Line
          key={`gx${x}`}
          x1={sx(x)} y1={sy(0)} x2={sx(x)} y2={sy(yMax)}
          stroke="#000" strokeWidth={x === 0 ? 0.8 : 0.3}
          strokeDasharray={x === 0 ? undefined : '1.5,2'}
        />
      ))}
      {/* 目盛ラベル */}
      {yTicks.map((y) => (
        <SvgText key={`ty${y}`} x={mL - 4} y={sy(y) + 2.4} textAnchor="end" style={AXIS_FONT}>
          {yFmt(y)}
        </SvgText>
      ))}
      {xTicks.map((x) => (
        <SvgText key={`tx${x}`} x={sx(x)} y={mT + ph + 9} textAnchor="middle" style={AXIS_FONT}>
          {String(x)}
        </SvgText>
      ))}
      {/* 軸名 */}
      <SvgText x={mL - 4} y={mT - 7} textAnchor="start" style={LABEL_FONT}>{yLabel}</SvgText>
      <SvgText x={mL + pw} y={mT + ph + 21} textAnchor="end" style={LABEL_FONT}>{xLabel}</SvgText>
      {/* 系列 */}
      {series.map((s, i) => (
        <Polyline
          key={`s${i}`}
          points={s.points.map((p) => `${sx(p.x)},${sy(Math.min(p.y, yMax))}`).join(' ')}
          fill="none" stroke="#000" strokeWidth={1}
          strokeDasharray={s.dashed ? '4,2' : undefined}
        />
      ))}
      {/* 凡例 */}
      {series.map((s, i) => (
        <Line
          key={`ll${i}`}
          x1={legendX} y1={mT + 8 + i * 10} x2={legendX + 18} y2={mT + 8 + i * 10}
          stroke="#000" strokeWidth={1}
          strokeDasharray={s.dashed ? '4,2' : undefined}
        />
      ))}
      {series.map((s, i) => (
        <SvgText key={`lt${i}`} x={legendX + 22} y={mT + 10.5 + i * 10} textAnchor="start" style={LABEL_FONT}>
          {s.label}
        </SvgText>
      ))}
      {/* 最大値マーカー */}
      {marker && (
        <>
          <Line
            x1={sx(marker.x)} y1={sy(marker.y)} x2={sx(marker.x)} y2={sy(0)}
            stroke="#000" strokeWidth={0.5} strokeDasharray="2,2"
          />
          <Circle cx={sx(marker.x)} cy={sy(marker.y)} r={2.2} fill="#000" />
          <SvgText
            x={sx(marker.x) + (marker.x > xMax * 0.6 ? -5 : 5)} y={sy(marker.y) - 5}
            textAnchor={marker.x > xMax * 0.6 ? 'end' : 'start'} style={LABEL_FONT}>
            {marker.label}
          </SvgText>
        </>
      )}
    </Svg>
  )
}

interface PondSectionProps {
  shape: PoolShape
  bottomWidthM: number
  slopeRatio: number
  waterDepthM: number
  freeboardM: number
  width?: number
  height?: number
}

// 貯留施設の横断面図（矩形／台形）
export function PondSection({
  shape, bottomWidthM, slopeRatio, waterDepthM, freeboardM,
  width = 440, height = 150,
}: PondSectionProps) {
  const mL = 58, mR = 58, mT = 22, mB = 26
  const pw = width - mL - mR
  const ph = height - mT - mB

  const totalDepth = waterDepthM + freeboardM
  const n = shape === 'rectangular' ? 0 : slopeRatio
  const fullTopW = bottomWidthM + 2 * n * totalDepth   // 天端（地盤面）での幅
  const waterTopW = bottomWidthM + 2 * n * waterDepthM // 設計水位での幅

  const sxw = pw / fullTopW
  const syh = ph / totalDepth

  const yTop = mT
  const yBot = mT + ph
  const yWater = mT + freeboardM * syh

  const xTL = mL
  const xTR = mL + pw
  const xBL = mL + n * totalDepth * sxw
  const xBR = xTR - n * totalDepth * sxw
  const xWL = mL + ((fullTopW - waterTopW) / 2) * sxw
  const xWR = xTR - ((fullTopW - waterTopW) / 2) * sxw

  return (
    <Svg width={width} height={height}>
      {/* 地盤面（天端から左右に延長） */}
      <Line x1={xTL - 22} y1={yTop} x2={xTL} y2={yTop} stroke="#000" strokeWidth={1} />
      <Line x1={xTR} y1={yTop} x2={xTR + 22} y2={yTop} stroke="#000" strokeWidth={1} />
      {/* 池の輪郭（左法面→底→右法面） */}
      <Polyline
        points={`${xTL},${yTop} ${xBL},${yBot} ${xBR},${yBot} ${xTR},${yTop}`}
        fill="none" stroke="#000" strokeWidth={1.2}
      />
      {/* 設計水位（破線）と記号 */}
      <Line x1={xWL} y1={yWater} x2={xWR} y2={yWater} stroke="#000" strokeWidth={0.8} strokeDasharray="5,2" />
      <SvgText x={xWR - 2} y={yWater - 4} textAnchor="end" style={LABEL_FONT}>▽ H.W.L</SvgText>
      {/* 寸法ラベル */}
      <SvgText x={(xBL + xBR) / 2} y={yBot + 11} textAnchor="middle" style={LABEL_FONT}>
        {`B = ${bottomWidthM.toFixed(2)} m`}
      </SvgText>
      <SvgText x={(xTL + xTR) / 2} y={yTop - 6} textAnchor="middle" style={LABEL_FONT}>
        {shape === 'rectangular' ? `B = ${bottomWidthM.toFixed(2)} m` : `T' = ${fullTopW.toFixed(2)} m`}
      </SvgText>
      {/* 右側: 水深・余裕高 */}
      <Line x1={xTR + 12} y1={yTop} x2={xTR + 12} y2={yWater} stroke="#000" strokeWidth={0.5} />
      <Line x1={xTR + 12} y1={yWater} x2={xTR + 12} y2={yBot} stroke="#000" strokeWidth={0.5} />
      <Line x1={xTR + 9} y1={yTop} x2={xTR + 15} y2={yTop} stroke="#000" strokeWidth={0.5} />
      <Line x1={xTR + 9} y1={yWater} x2={xTR + 15} y2={yWater} stroke="#000" strokeWidth={0.5} />
      <Line x1={xTR + 9} y1={yBot} x2={xTR + 15} y2={yBot} stroke="#000" strokeWidth={0.5} />
      <SvgText x={xTR + 18} y={(yTop + yWater) / 2 + 2.5} textAnchor="start" style={LABEL_FONT}>
        {`Hf = ${freeboardM.toFixed(2)}`}
      </SvgText>
      <SvgText x={xTR + 18} y={(yWater + yBot) / 2 + 2.5} textAnchor="start" style={LABEL_FONT}>
        {`h = ${waterDepthM.toFixed(2)}`}
      </SvgText>
      {/* 法面勾配 */}
      {shape !== 'rectangular' && (
        <SvgText x={(xTL + xBL) / 2 - 8} y={(yTop + yBot) / 2} textAnchor="end" style={LABEL_FONT}>
          {`1:${slopeRatio}`}
        </SvgText>
      )}
    </Svg>
  )
}

// 罫線や曲線と重なっても読めるよう、背景を白く抜いたラベル（7pt）
function LabelOnWhite({ x, y, anchor = 'start', children: text }: { x: number; y: number; anchor?: 'start' | 'end'; children: string }) {
  const w = [...text].reduce((s, c) => s + (/[!-~ ³²]/.test(c) ? 3.7 : 7), 0)
  return (
    <G>
      <Rect x={anchor === 'end' ? x - w - 1 : x - 1} y={y - 6} width={w + 2} height={8} fill="#fff" />
      <SvgText x={x} y={y} textAnchor={anchor} style={LABEL_FONT}>{text}</SvgText>
    </G>
  )
}

export interface TimePanel {
  yLabel: string
  yFmt: (v: number) => string
  series: ChartSeries[]
  inverted?: boolean                             // 上端を 0 として下向きに描く（雨量）
  levels?: { y: number; label: string; below?: boolean }[]
  marker?: { x: number; y: number; label: string }
}

// 時間軸を共有し、縦に並べたグラフ
export function TimePanels({ panels, width = 470, panelHeight, xMax, xStep, xLabel }: {
  panels: TimePanel[]; width?: number; panelHeight: number; xMax: number; xStep: number; xLabel: string
}) {
  const mL = 48, mR = 8, mT = 19, mB = 24
  const pw = width - mL - mR
  const ph = panelHeight - mT
  const sx = (x: number) => mL + (x / xMax) * pw
  const xTicks = ticksOf({ max: xMax, step: xStep })
  const bottom = panels.length * panelHeight
  return (
    <Svg width={width} height={bottom + mB}>
      {panels.map((p, k) => {
        const top = k * panelHeight + mT
        const scale = niceScale(Math.max(...p.series.flatMap((s) => s.points.map((q) => q.y)), ...(p.levels ?? []).map((l) => l.y), p.marker?.y ?? 0, 1e-9))
        const sy = (y: number) => (p.inverted ? top + (y / scale.max) * ph : top + ph - (y / scale.max) * ph)
        const right = p.marker && p.marker.x > xMax * 0.7
        return (
          <G key={p.yLabel}>
            {ticksOf(scale).map((y) => (
              <G key={`y${y}`}>
                <Line x1={mL} y1={sy(y)} x2={mL + pw} y2={sy(y)} stroke="#000" strokeWidth={y === 0 ? 0.8 : 0.3} strokeDasharray={y === 0 ? undefined : '1.5,2'} />
                <SvgText x={mL - 4} y={sy(y) + 2.4} textAnchor="end" style={AXIS_FONT}>{p.yFmt(y)}</SvgText>
              </G>
            ))}
            {xTicks.map((x) => (
              <Line key={`x${x}`} x1={sx(x)} y1={top} x2={sx(x)} y2={top + ph} stroke="#000" strokeWidth={x === 0 ? 0.8 : 0.3} strokeDasharray={x === 0 ? undefined : '1.5,2'} />
            ))}
            <SvgText x={4} y={top - 6} textAnchor="start" style={LABEL_FONT}>{p.yLabel}</SvgText>
            {(p.levels ?? []).map((l, i) => (
              <G key={`v${i}`}>
                <Line x1={mL} y1={sy(l.y)} x2={mL + pw} y2={sy(l.y)} stroke="#000" strokeWidth={0.7} strokeDasharray="6,2,1,2" />
                {l.label !== '' && <LabelOnWhite x={mL + 6} y={sy(l.y) + (l.below ? 9 : -3)}>{l.label}</LabelOnWhite>}
              </G>
            ))}
            {p.series.map((s) => (
              <Polyline key={s.label} points={s.points.map((q) => `${sx(q.x)},${sy(q.y)}`).join(' ')}
                fill="none" stroke="#000" strokeWidth={1} strokeDasharray={s.dashed ? '4,2' : undefined} />
            ))}
            {p.series.length > 1 && p.series.map((s, i) => (
              <G key={`l${s.label}`}>
                <Line x1={mL + 10} y1={top + 9 + i * 10} x2={mL + 28} y2={top + 9 + i * 10} stroke="#000" strokeWidth={1} strokeDasharray={s.dashed ? '4,2' : undefined} />
                <LabelOnWhite x={mL + 32} y={top + 11.5 + i * 10}>{s.label}</LabelOnWhite>
              </G>
            ))}
            {p.marker && (
              <G>
                <Circle cx={sx(p.marker.x)} cy={sy(p.marker.y)} r={2} fill="#000" />
                <LabelOnWhite x={sx(p.marker.x) + (right ? -6 : 6)} y={Math.max(top + 7, sy(p.marker.y) + (p.inverted ? -1 : 2))} anchor={right ? 'end' : 'start'}>{p.marker.label}</LabelOnWhite>
              </G>
            )}
          </G>
        )
      })}
      {xTicks.map((x) => (
        <SvgText key={x} x={sx(x)} y={bottom + 9} textAnchor="middle" style={AXIS_FONT}>{String(x)}</SvgText>
      ))}
      <SvgText x={mL + pw} y={bottom + 20} textAnchor="end" style={LABEL_FONT}>{xLabel}</SvgText>
    </Svg>
  )
}

export interface StageLevel { depthM: number; label: string }

// 水位－面積、水位－容量の曲線。縦軸が池底からの水位。主な水位は右側にまとめて示す
export function StageChart({ width = 470, height, labelWidth = 130, topM, valueAt, xLabel, levels }: {
  width?: number; height: number; labelWidth?: number
  topM: number                                   // 天端の高さ。これより上は破線で延長する
  valueAt: (depthM: number) => number
  xLabel: string
  levels: StageLevel[]
}) {
  const mL = 34, mT = 18, mB = 28
  const pw = width - mL - labelWidth
  const ph = height - mT - mB
  const curveMax = Math.max(topM, ...levels.map((l) => l.depthM), 0.1)
  const yScale = niceScale(curveMax, 5)
  const xScale = niceScale(valueAt(curveMax), pw < 200 ? 3 : 4)
  const sx = (v: number) => mL + (v / xScale.max) * pw
  const sy = (h: number) => mT + ph - (h / yScale.max) * ph
  const curve = (from: number, to: number) => Array.from({ length: 41 }, (_, i) => from + ((to - from) * i) / 40)
    .map((h) => `${sx(valueAt(h))},${sy(h)}`).join(' ')
  const labelY = spreadLabels(levels.map((l) => sy(l.depthM)), 10, mT + ph)
  const digits = yScale.step < 0.1 ? 2 : 1
  return (
    <Svg width={width} height={height}>
      {ticksOf(yScale).map((h) => (
        <G key={`y${h}`}>
          <Line x1={mL} y1={sy(h)} x2={mL + pw} y2={sy(h)} stroke="#000" strokeWidth={h === 0 ? 0.8 : 0.3} strokeDasharray={h === 0 ? undefined : '1.5,2'} />
          <SvgText x={mL - 4} y={sy(h) + 2.4} textAnchor="end" style={AXIS_FONT}>{h.toFixed(digits)}</SvgText>
        </G>
      ))}
      {ticksOf(xScale).map((v) => (
        <G key={`x${v}`}>
          <Line x1={sx(v)} y1={mT} x2={sx(v)} y2={mT + ph} stroke="#000" strokeWidth={v === 0 ? 0.8 : 0.3} strokeDasharray={v === 0 ? undefined : '1.5,2'} />
          <SvgText x={sx(v)} y={mT + ph + 9} textAnchor="middle" style={AXIS_FONT}>{Math.round(v).toLocaleString()}</SvgText>
        </G>
      ))}
      <SvgText x={4} y={mT - 7} textAnchor="start" style={LABEL_FONT}>水位 H (m)　池底から</SvgText>
      <SvgText x={mL + pw} y={mT + ph + 21} textAnchor="end" style={LABEL_FONT}>{xLabel}</SvgText>
      {levels.map((l, i) => (
        <G key={l.label}>
          <Line x1={mL} y1={sy(l.depthM)} x2={mL + pw} y2={sy(l.depthM)} stroke="#000" strokeWidth={0.7} strokeDasharray="6,2,1,2" />
          <Line x1={mL + pw} y1={sy(l.depthM)} x2={mL + pw + 10} y2={labelY[i]} stroke="#000" strokeWidth={0.4} />
          <Circle cx={sx(valueAt(l.depthM))} cy={sy(l.depthM)} r={1.8} fill="#000" />
          <SvgText x={mL + pw + 12} y={labelY[i] + 2.4} textAnchor="start" style={LABEL_FONT}>{l.label}</SvgText>
        </G>
      ))}
      <Polyline points={curve(0, topM)} fill="none" stroke="#000" strokeWidth={1.2} />
      {curveMax > topM + 1e-9 && <Polyline points={curve(topM, curveMax)} fill="none" stroke="#000" strokeWidth={1} strokeDasharray="3,2" />}
    </Svg>
  )
}
