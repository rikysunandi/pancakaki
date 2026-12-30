import { calculateTree } from 'family-chart'
import { expect, it } from 'vitest'
import { keluargaBesar, keluargaUji } from '../src/data/contoh'
import type { Family } from '../src/domain/types'

/** Mengukur berapa orang yang ditampilkan family-chart dari data yang sama. */
function measure(family: Family, mainId: string) {
  const data = family.persons.map((p) => ({
    id: p.id,
    data: { gender: p.gender === 'P' ? ('F' as const) : ('M' as const) },
    rels: {
      parents: family.parentChild.filter((l) => l.childId === p.id).map((l) => l.parentId).slice(0, 2),
      children: family.parentChild.filter((l) => l.parentId === p.id).map((l) => l.childId),
      spouses: family.unions.filter((u) => u.partnerIds.includes(p.id)).map((u) => u.partnerIds.find((id) => id !== p.id)!),
    },
  }))
  const start = performance.now()
  const tree = calculateTree(data as never, { main_id: mainId, show_siblings_of_main: true })
  const shown = tree.data.map((d) => d.data.id)
  return { total: family.persons.length, orang: new Set(shown).size, kartu: shown.length, ms: Math.round(performance.now() - start) }
}

it('family-chart tidak menampilkan seluruh pohon sekaligus', () => {
  const uji = keluargaUji()
  const besar = keluargaBesar(500, 1)
  const young = besar.parentChild.at(-1)!.childId
  const hasil = {
    'uji, pusat leluhur': measure(uji, 'karta'),
    'uji, pusat cucu': measure(uji, 'nina'),
    '500, pusat leluhur': measure(besar, 'o0'),
    '500, pusat keturunan termuda': measure(besar, young),
  }
  console.table(hasil)
  expect(hasil['uji, pusat cucu'].orang).toBeLessThan(uji.persons.length)
})
