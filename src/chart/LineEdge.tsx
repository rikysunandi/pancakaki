import { EdgeLabelRenderer, type Edge, type EdgeProps } from '@xyflow/react'
import { memo } from 'react'
import type { ChartLine } from './layout'

export type LineEdgeType = Edge<{ line: ChartLine; highlighted: boolean }, 'garis'>

export const LineEdge = memo(function LineEdge({ data }: EdgeProps<LineEdgeType>) {
  if (!data) return null
  const { line, highlighted } = data
  const d = line.points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join('')
  return (
    <>
      <path d={d} className={`garis ${line.kind} ${line.parentType ?? ''} ${highlighted ? 'disorot' : ''}`} />
      {line.label && line.labelAt && (
        <EdgeLabelRenderer>
          <span className="label-garis" style={{ transform: `translate(-50%, -50%) translate(${line.labelAt.x}px, ${line.labelAt.y}px)` }}>
            {line.label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  )
})
