import { Position, ReactFlow, useReactFlow, type EdgeTypes, type NodeHandle, type NodeTypes } from '@xyflow/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Family } from '../domain/types'
import { CARD_HEIGHT, CARD_WIDTH, type ChartLayout } from './layout'
import { LineEdge, type LineEdgeType } from './LineEdge'
import { PersonCard, type PersonNode } from './PersonCard'
import { MIN_ZOOM } from './useFit'
import type { LayoutState } from './useLayout'

const nodeTypes: NodeTypes = { orang: PersonCard }
const edgeTypes: EdgeTypes = { garis: LineEdge }
const READABLE_ZOOM = 0.45
/* Titik sambung ditulis langsung. Bila tidak, React Flow mengukurnya ulang setiap kartu diperbarui,
   dan garis dapat hilang ketika pembaruannya beruntun. */
const HANDLES: NodeHandle[] = [
  { type: 'target', position: Position.Top, x: CARD_WIDTH / 2, y: 0 },
  { type: 'source', position: Position.Bottom, x: CARD_WIDTH / 2, y: CARD_HEIGHT },
]

interface Props {
  family: Family
  state: LayoutState
  collapsed: ReadonlySet<string>
  selectedId: string | null
  centerId: string | null
  onSelect: (id: string | null) => void
  onToggle: (id: string) => void
  fit: (layout: ChartLayout) => number
}

export function FamilyChart({ family, state, collapsed, selectedId, centerId, onSelect, onToggle, fit }: Props) {
  const flow = useReactFlow()
  const { layout } = state
  const [initial] = useState({ family, layout })
  const parentIds = useMemo(() => new Set(family.parentChild.map((l) => l.parentId)), [family])

  const nodes = useMemo<PersonNode[]>(
    () => family.persons.flatMap((person) => {
      const position = layout.persons.get(person.id)
      return position
        ? [{
            id: person.id, type: 'orang' as const, position, width: CARD_WIDTH, height: CARD_HEIGHT, handles: HANDLES,
            selected: person.id === selectedId, focusable: false,
            data: {
              person, onSelect, onToggle,
              hasChildren: parentIds.has(person.id),
              collapsed: collapsed.has(person.id),
              isCenter: person.id === centerId,
            },
          }]
        : []
    }),
    [family, layout, parentIds, collapsed, selectedId, centerId, onSelect, onToggle],
  )

  const edges = useMemo<LineEdgeType[]>(
    () => layout.lines.map((line) => {
      const highlighted = selectedId !== null && line.personIds.includes(selectedId)
      return {
        id: line.id, type: 'garis', source: line.personIds[0]!, target: line.personIds.at(-1)!,
        focusable: false, zIndex: highlighted ? 1 : 0, data: { line, highlighted },
      }
    }),
    [layout, selectedId],
  )

  // Pohon baru dipaskan ke layar. Bila hasilnya terlalu kecil untuk dibaca, mulai dari leluhur.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const zoom = fit(initial.layout)
      const root = initial.family.persons[0] && initial.layout.persons.get(initial.family.persons[0].id)
      if (root && zoom < READABLE_ZOOM) {
        void flow.setCenter(root.x + CARD_WIDTH, root.y + 220, { zoom: 0.8 })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [flow, fit, initial])

  // Orang yang cabangnya dilipat atau dibuka tetap di tempatnya di layar.
  const previous = useRef({ layout, collapsed })
  useEffect(() => {
    const before = previous.current
    previous.current = { layout, collapsed }
    if (before.layout === layout) return
    const anchor = selectedId ?? centerId
    const from = anchor && before.layout.persons.get(anchor)
    const to = anchor && layout.persons.get(anchor)
    if (!from || !to) return
    const { x, y, zoom } = flow.getViewport()
    void flow.setViewport({ x: x + (from.x - to.x) * zoom, y: y + (from.y - to.y) * zoom, zoom })
  }, [flow, layout, collapsed, selectedId, centerId])

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      minZoom={MIN_ZOOM}
      maxZoom={2}
      nodesDraggable={false}
      nodesConnectable={false}
      onlyRenderVisibleElements
      zoomOnDoubleClick={false}
      onPaneClick={() => onSelect(null)}
      deleteKeyCode={null}
      aria-label="Bagan pohon keluarga"
    />
  )
}
