import type { ELK, ElkExtendedEdge, ElkNode, ElkPort } from 'elkjs/lib/elk-api'
import type { Family, ParentChild, ParentType, Union } from '../domain/types'

export const CARD_WIDTH = 212
export const CARD_HEIGHT = 88
const COUPLE_GAP = 56
const BUS_START = 24
const BUS_STEP = 12
const BUS_INSET = 48

export interface Point {
  x: number
  y: number
}

export interface ChartLine {
  id: string
  kind: 'pasangan' | 'anak'
  points: Point[]
  personIds: string[]
  parentType?: ParentType
  label?: string
  labelAt?: Point
}

export interface ChartLayout {
  persons: Map<string, Point>
  lines: ChartLine[]
}

interface Block {
  id: string
  order: string[]
  unions: Union[]
  height: number
  /** Titik keluar garis anak, relatif terhadap blok. */
  exits: Map<string, Point>
}

const cardX = (index: number) => index * (CARD_WIDTH + COUPLE_GAP)

function groupCouples(ids: string[], unions: Union[]): { members: string[]; unions: Union[] }[] {
  const adjacent = new Map<string, Union[]>(ids.map((id) => [id, []]))
  for (const union of unions) for (const id of union.partnerIds) adjacent.get(id)!.push(union)

  const seen = new Set<string>()
  const groups = []
  for (const start of ids) {
    if (seen.has(start)) continue
    seen.add(start)
    const members = [start]
    const own = new Set<Union>()
    for (const id of members) {
      for (const union of adjacent.get(id)!) {
        own.add(union)
        for (const other of union.partnerIds) {
          if (!seen.has(other)) {
            seen.add(other)
            members.push(other)
          }
        }
      }
    }
    groups.push({ members, unions: [...own] })
  }
  return groups
}

/** Orang dengan pasangan terbanyak di tengah, pasangannya bergantian di kanan dan kiri. */
function orderMembers(members: string[], unions: Union[]): string[] {
  const mates = new Map<string, string[]>(members.map((id) => [id, []]))
  for (const { partnerIds: [a, b] } of unions) {
    mates.get(a)!.push(b)
    mates.get(b)!.push(a)
  }
  const hub = members.reduce((best, id) => (mates.get(id)!.length > mates.get(best)!.length ? id : best))
  const placed = new Map<string, number>([[hub, 0]])
  let left = 0
  let right = 0
  const queue = [hub]
  for (const id of queue) {
    for (const mate of mates.get(id)!) {
      if (placed.has(mate)) continue
      const side = placed.get(id)!
      const toRight = side === 0 ? right <= -left : side > 0
      placed.set(mate, toRight ? ++right : --left)
      queue.push(mate)
    }
  }
  return [...members].sort((a, b) => placed.get(a)! - placed.get(b)!)
}

function buildBlock(members: string[], unions: Union[], index: number): Block {
  const order = orderMembers(members, unions)
  const exits = new Map<string, Point>()
  let buses = 0
  for (const union of unions) {
    const [i, j] = union.partnerIds.map((id) => order.indexOf(id)).sort((a, b) => a - b) as [number, number]
    if (j - i === 1) {
      exits.set(union.id, { x: cardX(j) - COUPLE_GAP / 2, y: CARD_HEIGHT / 2 })
    } else {
      // Pasangan tidak bersebelahan: garisnya lewat di bawah kartu di antaranya.
      const hubLeft = Math.abs(i - (order.length - 1) / 2) < Math.abs(j - (order.length - 1) / 2)
      const gapX = hubLeft ? cardX(j) - COUPLE_GAP / 2 : cardX(i + 1) - COUPLE_GAP / 2
      exits.set(union.id, { x: gapX - 10, y: CARD_HEIGHT + BUS_START + BUS_STEP * buses++ })
    }
  }
  return {
    id: `blok-${index}`,
    order,
    unions,
    height: CARD_HEIGHT + (buses ? BUS_START + BUS_STEP * buses : 0),
    exits,
  }
}

interface ChildEdge {
  id: string
  childId: string
  parentIds: string[]
  type: ParentType
  unionId?: string
}

/** Dua orang tua yang berpasangan dengan jenis hubungan sama digabung menjadi satu garis. */
function childEdges(links: ParentChild[], unions: Union[]): ChildEdge[] {
  const byChild = new Map<string, ParentChild[]>()
  for (const link of links) byChild.set(link.childId, [...(byChild.get(link.childId) ?? []), link])

  const edges: ChildEdge[] = []
  for (const [childId, own] of byChild) {
    const rest = new Set(own)
    for (const union of unions) {
      const pair = union.partnerIds.map((id) => [...rest].find((l) => l.parentId === id))
      const [a, b] = pair
      if (a && b && a.type === b.type) {
        edges.push({ id: `${a.id}+${b.id}`, childId, parentIds: [...union.partnerIds], type: a.type, unionId: union.id })
        rest.delete(a)
        rest.delete(b)
      }
    }
    for (const l of rest) edges.push({ id: l.id, childId, parentIds: [l.parentId], type: l.type })
  }
  return edges
}

const UNION_LABEL: Partial<Record<Union['status'], string>> = { 'cerai-hidup': 'cerai' }
const PARENT_LABEL: Partial<Record<ParentType, string>> = {
  angkat: 'anak angkat',
  tiri: 'anak tiri',
  'tidak-diketahui': 'belum pasti',
}

export async function layoutFamily(elk: ELK, family: Family, hidden: ReadonlySet<string> = new Set()): Promise<ChartLayout> {
  const ids = family.persons.map((p) => p.id).filter((id) => !hidden.has(id))
  const visible = new Set(ids)
  const unions = family.unions.filter((u) => u.partnerIds.every((id) => visible.has(id)))
  const links = family.parentChild.filter((l) => visible.has(l.parentId) && visible.has(l.childId))

  const blocks = groupCouples(ids, unions).map((g, i) => buildBlock(g.members, g.unions, i))
  const blockOf = new Map<string, Block>()
  for (const block of blocks) for (const id of block.order) blockOf.set(id, block)

  const children = childEdges(links, unions)
  const usedPorts = new Set<string>()
  const elkEdges: ElkExtendedEdge[] = []
  const inBlock: ChildEdge[] = []
  const sourcePort = (e: ChildEdge) => (e.unionId ? `u:${e.unionId}` : `k:${e.parentIds[0]}`)
  for (const edge of children) {
    if (blockOf.get(edge.parentIds[0]!) === blockOf.get(edge.childId)) {
      inBlock.push(edge)
      continue
    }
    const target = `a:${edge.childId}`
    usedPorts.add(sourcePort(edge)).add(target)
    elkEdges.push({ id: edge.id, sources: [sourcePort(edge)], targets: [target] })
  }

  const elkNodes: ElkNode[] = blocks.map((block) => {
    const ports: ElkPort[] = []
    const add = (id: string, x: number, side: 'NORTH' | 'SOUTH') => {
      if (!usedPorts.has(id)) return
      ports.push({
        id, x, y: side === 'NORTH' ? 0 : block.height, width: 0, height: 0,
        layoutOptions: { 'elk.port.side': side },
      })
    }
    block.order.forEach((id, i) => {
      add(`a:${id}`, cardX(i) + CARD_WIDTH / 2, 'NORTH')
      add(`k:${id}`, cardX(i) + CARD_WIDTH / 2, 'SOUTH')
    })
    for (const [unionId, exit] of block.exits) add(`u:${unionId}`, exit.x, 'SOUTH')
    return {
      id: block.id,
      width: cardX(block.order.length) - COUPLE_GAP,
      height: block.height,
      ports,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS', 'elk.alignment': 'TOP' },
    }
  })

  const result = await elk.layout({
    id: 'akar',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.layering.strategy': 'NETWORK_SIMPLEX',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.spacing.nodeNode': '40',
      'elk.spacing.edgeNode': '24',
      'elk.layered.spacing.nodeNodeBetweenLayers': '64',
      'elk.layered.spacing.edgeNodeBetweenLayers': '28',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '12',
      'elk.spacing.componentComponent': '80',
    },
    children: elkNodes,
    edges: elkEdges,
  })

  const origin = new Map(result.children!.map((n) => [n.id, { x: n.x!, y: n.y! }]))
  const persons = new Map<string, Point>()
  for (const block of blocks) {
    const at = origin.get(block.id)!
    block.order.forEach((id, i) => persons.set(id, { x: at.x + cardX(i), y: at.y }))
  }

  const lines: ChartLine[] = []
  for (const block of blocks) {
    const at = origin.get(block.id)!
    for (const union of block.unions) {
      const exit = block.exits.get(union.id)!
      const [a, b] = union.partnerIds.map((id) => persons.get(id)!).sort((p, q) => p.x - q.x) as [Point, Point]
      const y = at.y + exit.y
      const adjacent = exit.y < CARD_HEIGHT
      const label = UNION_LABEL[union.status]
      lines.push({
        id: `pasangan:${union.id}`,
        kind: 'pasangan',
        personIds: [...union.partnerIds],
        points: adjacent
          ? [{ x: a.x + CARD_WIDTH, y }, { x: b.x, y }]
          : [
              { x: a.x + CARD_WIDTH - BUS_INSET, y: a.y + CARD_HEIGHT },
              { x: a.x + CARD_WIDTH - BUS_INSET, y },
              { x: b.x + BUS_INSET, y },
              { x: b.x + BUS_INSET, y: b.y + CARD_HEIGHT },
            ],
        ...(label ? { label, labelAt: { x: at.x + exit.x - (adjacent ? 0 : 36), y: adjacent ? y - 12 : y } } : {}),
      })
    }
  }

  const routed = new Map(result.edges!.map((e) => [e.id, (e as ElkExtendedEdge).sections![0]!]))
  const childLine = (edge: ChildEdge, points: Point[]): ChartLine => {
    const end = points.at(-1)!
    const label = PARENT_LABEL[edge.type]
    return {
      id: `anak:${edge.id}`,
      kind: 'anak',
      parentType: edge.type,
      personIds: [...edge.parentIds, edge.childId],
      points,
      ...(label ? { label, labelAt: { x: end.x, y: end.y - 14 } } : {}),
    }
  }
  for (const edge of children) {
    const section = routed.get(edge.id)
    if (!section) continue
    const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]
    // ELK memulai garis di tepi bawah blok; sambungkan ke garis pasangan atau kartu.
    const block = blockOf.get(edge.parentIds[0]!)!
    const exitY = edge.unionId ? block.exits.get(edge.unionId)!.y : CARD_HEIGHT
    points.unshift({ x: section.startPoint.x, y: origin.get(block.id)!.y + exitY })
    lines.push(childLine(edge, points))
  }
  // Orang tua dan anak dalam satu blok pasangan: garis memutar di atas kartu.
  for (const edge of inBlock) {
    const from = persons.get(edge.parentIds[0]!)!
    const to = persons.get(edge.childId)!
    const y = from.y - 18
    const x1 = from.x + CARD_WIDTH / 2 + 24
    const x2 = to.x + CARD_WIDTH / 2 + 24
    lines.push(childLine(edge, [{ x: x1, y: from.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: to.y }]))
  }
  return { persons, lines }
}
