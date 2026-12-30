import type { Family, Person } from './types'

const byId = (family: Family, ids: Iterable<string>): Person[] => {
  const wanted = new Set(ids)
  return family.persons.filter((p) => wanted.has(p.id))
}

export const partnersOf = (family: Family, id: string) =>
  byId(family, family.unions.filter((u) => u.partnerIds.includes(id)).flatMap((u) => u.partnerIds).filter((p) => p !== id))

export const parentsOf = (family: Family, id: string) =>
  byId(family, family.parentChild.filter((l) => l.childId === id).map((l) => l.parentId))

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
