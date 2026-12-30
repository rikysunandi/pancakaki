import type { Family, ParentType, Person, UnionStatus } from './types'

const byId = (family: Family, ids: Iterable<string>): Person[] => {
  const wanted = new Set(ids)
  return family.persons.filter((p) => wanted.has(p.id))
}

export const partnersOf = (family: Family, id: string) =>
  byId(family, family.unions.filter((u) => u.partnerIds.includes(id)).flatMap((u) => u.partnerIds).filter((p) => p !== id))

export const parentsOf = (family: Family, id: string) =>
  byId(family, family.parentChild.filter((l) => l.childId === id).map((l) => l.parentId))

export interface Relative {
  kind: 'orang-tua' | 'pasangan' | 'anak' | 'saudara'
  person: Person
  /** Kosong untuk saudara, karena hubungannya dihitung dari orang tua yang sama. */
  linkId?: string
  status?: UnionStatus | ParentType
}

export function relativesOf(family: Family, id: string): Relative[] {
  const persons = new Map(family.persons.map((p) => [p.id, p]))
  const found: Relative[] = []
  const add = (kind: Relative['kind'], personId: string, link?: { id: string; status: UnionStatus | ParentType }) => {
    const person = persons.get(personId)
    if (person) found.push(link ? { kind, person, linkId: link.id, status: link.status } : { kind, person })
  }
  for (const u of family.unions) {
    if (u.partnerIds.includes(id)) add('pasangan', u.partnerIds[0] === id ? u.partnerIds[1] : u.partnerIds[0], u)
  }
  for (const l of family.parentChild) {
    if (l.childId === id) add('orang-tua', l.parentId, { id: l.id, status: l.type })
    if (l.parentId === id) add('anak', l.childId, { id: l.id, status: l.type })
  }
  const parents = new Set(parentsOf(family, id).map((p) => p.id))
  const siblings = new Set(family.parentChild.filter((l) => parents.has(l.parentId) && l.childId !== id).map((l) => l.childId))
  for (const sibling of siblings) add('saudara', sibling)
  return found
}

const normalize = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')

/** Anggota yang namanya memuat, atau termuat dalam, nama yang sedang diketik. */
export function similarNames(family: Family, name: string, limit = 3): Person[] {
  const typed = normalize(name)
  if (typed.length < 3) return []
  return family.persons.filter((p) => {
    const other = normalize(p.fullName)
    return !p.isPlaceholder && (other.includes(typed) || (other.length >= 3 && ` ${typed} `.includes(` ${other} `)))
  }).slice(0, limit)
}
