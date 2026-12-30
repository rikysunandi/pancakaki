import { useContext, useState } from 'react'
import { PhotoLinks } from '../data/photos'
import type { Person } from '../domain/types'

const initials = (name: string) => name.split(' ').slice(0, 2).map((w) => w[0]).join('')

export function Avatar({ person }: { person: Person }) {
  const link = useContext(PhotoLinks).get(person.photoId ?? '')
  const [broken, setBroken] = useState<string>()
  return (
    <span className="inisial" aria-hidden="true">
      {person.isPlaceholder ? '?' : initials(person.fullName)}
      {link && link !== broken && <img src={link} alt="" width={44} height={44} draggable={false} onError={() => setBroken(link)} />}
    </span>
  )
}
