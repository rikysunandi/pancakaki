import type { Family } from './types'

/**
 * Orang yang tersembunyi karena cabangnya dilipat. Seseorang hanya hilang bila
 * tidak ada jalur lain yang masih terlihat, sehingga anak dari pernikahan
 * antarkerabat tetap tampil lewat orang tua yang cabangnya masih terbuka.
 */
export function hiddenPersons(family: Family, collapsed: ReadonlySet<string>): Set<string> {
  const hidden = new Set<string>()
  if (collapsed.size === 0) return hidden

  const parents = new Map<string, string[]>()
  const partners = new Map<string, Set<string>>()
  const addPartner = (a: string, b: string) => {
    if (!partners.has(a)) partners.set(a, new Set())
    partners.get(a)!.add(b)
  }
  for (const link of family.parentChild) {
    parents.set(link.childId, [...(parents.get(link.childId) ?? []), link.parentId])
  }
  for (const { partnerIds: [a, b] } of family.unions) {
    addPartner(a, b)
    addPartner(b, a)
  }

  let changed = true
  while (changed) {
    changed = false
    for (const { id } of family.persons) {
      if (hidden.has(id)) continue
      const own = parents.get(id)
      const mates = partners.get(id)
      const hide = own
        ? own.some((p) => collapsed.has(p)) || own.every((p) => hidden.has(p))
        : mates !== undefined && [...mates].every((m) => hidden.has(m))
      if (hide) {
        hidden.add(id)
        changed = true
      }
    }
  }
  return hidden
}

/** Orang yang cabangnya perlu dilipat agar hanya `generations` generasi pertama yang tampil. */
export function collapseBelow(family: Family, generations: number): Set<string> {
  const depth = new Map(family.persons.map((p) => [p.id, 0]))
  const raise = (id: string, value: number) => {
    if (value <= depth.get(id)!) return false
    depth.set(id, value)
    return true
  }
  // Jumlah putaran dibatasi agar data hubungan yang melingkar tidak membuat perulangan tanpa akhir.
  let changed = true
  for (let round = 0; changed && round < family.persons.length; round++) {
    changed = false
    for (const l of family.parentChild) changed = raise(l.childId, depth.get(l.parentId)! + 1) || changed
    for (const { partnerIds: [a, b] } of family.unions) {
      changed = raise(a, depth.get(b)!) || changed
      changed = raise(b, depth.get(a)!) || changed
    }
  }
  return new Set(family.parentChild.map((l) => l.parentId).filter((id) => depth.get(id)! >= generations - 1))
}
