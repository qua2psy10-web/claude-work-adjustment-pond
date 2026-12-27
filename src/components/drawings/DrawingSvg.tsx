import { FONT_SIZE, type Drawing } from '../../drawings/sheet'

// 図面を画面に表示する。PDF と同じ図で、狭い画面では横にスクロールして見る
export function DrawingSvg({ title, drawing }: { title: string; drawing: Drawing }) {
  return (
    <figure>
      <figcaption className="text-sm font-medium text-gray-700 mb-1">{title}</figcaption>
      <div className="overflow-x-auto border border-gray-200 rounded bg-white p-2">
        <svg viewBox={`0 0 ${drawing.width} ${drawing.height}`} role="img" aria-label={title} className="w-full min-w-[680px]">
          {drawing.shapes.map((s, i) => {
            if (s.kind === 'text') {
              return (
                <text key={i} x={s.x} y={s.y} textAnchor={s.anchor} fontSize={FONT_SIZE} fill="#000"
                  transform={s.vertical ? `rotate(-90 ${s.x} ${s.y})` : undefined}>{s.text}</text>
              )
            }
            const line = { fill: s.fill ?? 'none', stroke: s.width > 0 ? '#000' : 'none', strokeWidth: s.width }
            if (s.kind === 'circle') return <circle key={i} cx={s.x} cy={s.y} r={s.r} {...line} />
            const points = s.points.map((p) => p.join(',')).join(' ')
            return s.closed
              ? <polygon key={i} points={points} strokeDasharray={s.dash} {...line} />
              : <polyline key={i} points={points} strokeDasharray={s.dash} {...line} />
          })}
        </svg>
      </div>
    </figure>
  )
}
