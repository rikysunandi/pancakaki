import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { memo } from 'react'
import type { Person } from '../domain/types'

export type PersonNode = Node<
  {
    person: Person
    hasChildren: boolean
    collapsed: boolean
    isCenter: boolean
    onSelect: (id: string) => void
    onToggle: (id: string) => void
  },
  'orang'
>

const year = (value?: number, approx?: boolean) => (value ? `${approx ? '±' : ''}${value}` : '?')

export function lifeSpan(person: Person): string {
  if (person.lifeStatus === 'wafat') return `${year(person.birthYear, person.birthApprox)}–${year(person.deathYear, person.deathApprox)}, wafat`
  if (person.birthYear) return `Lahir ${year(person.birthYear, person.birthApprox)}`
  return 'Lahir: belum diisi'
}

const initials = (name: string) => name.split(' ').slice(0, 2).map((w) => w[0]).join('')

export const PersonCard = memo(function PersonCard({ data, selected }: NodeProps<PersonNode>) {
  const { person, hasChildren, collapsed, isCenter, onSelect, onToggle } = data
  const className = ['kartu', person.lifeStatus === 'wafat' && 'wafat', person.isPlaceholder && 'kosong', selected && 'terpilih', isCenter && 'pusat']
    .filter(Boolean).join(' ')
  return (
    <div className={className}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <button type="button" className="kartu-isi" aria-pressed={selected} onClick={() => onSelect(person.id)}>
        <span className="inisial" aria-hidden="true">{person.isPlaceholder ? '?' : initials(person.fullName)}</span>
        <span className="kartu-teks">
          <span className="nama">{person.fullName}</span>
          {!person.isPlaceholder && <span className="tahun">{lifeSpan(person)}</span>}
        </span>
      </button>
      {hasChildren && (
        <button
          type="button"
          className="lipat"
          aria-expanded={!collapsed}
          aria-label={`${collapsed ? 'Buka' : 'Lipat'} cabang ${person.fullName}`}
          onClick={() => onToggle(person.id)}
        >
          {collapsed ? '+' : '−'}
        </button>
      )}
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
})
