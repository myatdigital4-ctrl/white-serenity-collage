import React from 'react'
import { resolveCanvasFormat } from '../data/formats'

export default function TemplateThumb({ template, formatId }) {
  const fmt = resolveCanvasFormat(formatId, template)
  const ratio = fmt ? fmt.width / fmt.height : 1
  const vbW = ratio >= 1 ? 64 : Math.max(26, Math.round(64 * ratio))
  const vbH = ratio >= 1 ? Math.max(26, Math.round(64 / ratio)) : 64
  const pad = template.equal ? 2 : 3.5
  const gap = template.equal ? 1.2 : 2
  const innerW = vbW - pad * 2
  const innerH = vbH - pad * 2
  const eps = 0.002

  return (
    <svg
      className="tpl-svg"
      viewBox={`0 0 ${vbW} ${vbH}`}
      width={vbW}
      height={vbH}
      aria-hidden="true"
    >
      <rect x="0.5" y="0.5" width={vbW - 1} height={vbH - 1} rx="2.5" className="tpl-svg-bg" />
      {template.slots.map((s) => {
        const iL = s.x <= eps ? 0 : gap / 2
        const iR = s.x + s.w >= 1 - eps ? 0 : gap / 2
        const iT = s.y <= eps ? 0 : gap / 2
        const iB = s.y + s.h >= 1 - eps ? 0 : gap / 2
        const x = pad + s.x * innerW + iL
        const y = pad + s.y * innerH + iT
        const w = Math.max(2, s.w * innerW - iL - iR)
        const h = Math.max(2, s.h * innerH - iT - iB)
        return (
          <rect
            key={s.id}
            x={x}
            y={y}
            width={w}
            height={h}
            rx={template.equal ? '0.6' : '1.1'}
            className={s.elevated ? 'tpl-svg-slot elevated' : 'tpl-svg-slot'}
          />
        )
      })}
    </svg>
  )
}
