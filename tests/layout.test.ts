import ELK from 'elkjs/lib/elk.bundled.js'
import { describe, expect, it } from 'vitest'
import { CARD_HEIGHT, CARD_WIDTH, layoutFamily, type ChartLayout } from '../src/chart/layout'
import { keluargaBesar, keluargaUji } from '../src/data/contoh'
import type { Family } from '../src/domain/types'
import { collapseBelow, hiddenPersons } from '../src/domain/visibility'

const elk = new ELK()

function overlaps(layout: ChartLayout) {
  const cards = [...layout.persons.entries()]
  const found: string[] = []
  cards.forEach(([a, p], i) => {
    for (const [b, q] of cards.slice(i + 1)) {
      if (Math.abs(p.x - q.x) < CARD_WIDTH && Math.abs(p.y - q.y) < CARD_HEIGHT) found.push(`${a}/${b}`)
    }
  })
  return found
}

/** Ruas garis yang menembus bagian dalam kartu orang yang tidak terkait. */
function linesThroughCards(layout: ChartLayout) {
  const found: string[] = []
  for (const line of layout.lines) {
    line.points.slice(1).forEach((q, i) => {
      const p = line.points[i]!
      for (const [id, c] of layout.persons) {
        if (Math.max(p.x, q.x) > c.x + 1 && Math.min(p.x, q.x) < c.x + CARD_WIDTH - 1 &&
            Math.max(p.y, q.y) > c.y + 1 && Math.min(p.y, q.y) < c.y + CARD_HEIGHT - 1) found.push(`${line.id} x ${id}`)
      }
    })
  }
  return found
}

function check(family: Family, layout: ChartLayout) {
  expect(layout.persons.size).toBe(family.persons.length)
  expect(overlaps(layout)).toEqual([])
  expect(linesThroughCards(layout)).toEqual([])
  for (const { partnerIds: [a, b] } of family.unions) {
    expect(layout.persons.get(a)!.y).toBe(layout.persons.get(b)!.y)
  }
  for (const { parentId, childId } of family.parentChild) {
    expect(layout.persons.get(childId)!.y).toBeGreaterThan(layout.persons.get(parentId)!.y + CARD_HEIGHT)
  }
  // Setiap hubungan tergambar.
  const drawn = layout.lines.filter((l) => l.kind === 'anak')
  for (const { parentId, childId } of family.parentChild) {
    expect(drawn.some((l) => l.personIds.at(-1) === childId && l.personIds.includes(parentId))).toBe(true)
  }
  expect(layout.lines.filter((l) => l.kind === 'pasangan')).toHaveLength(family.unions.length)
  // Garis anak menyambung ke kartu anak, dan ke kartu orang tua bila hanya satu.
  for (const line of drawn) {
    const child = layout.persons.get(line.personIds.at(-1)!)!
    expect(line.points.at(-1)!.y).toBeCloseTo(child.y)
    if (line.personIds.length === 2) {
      expect(line.points[0]!.y).toBeCloseTo(layout.persons.get(line.personIds[0]!)!.y + CARD_HEIGHT)
    }
  }
}

describe('tata letak bagan', () => {
  it('menampilkan semua kasus keluarga uji dengan benar', async () => {
    const family = keluargaUji()
    const layout = await layoutFamily(elk, family)
    check(family, layout)
    const labels = layout.lines.map((l) => l.label).filter(Boolean)
    expect(labels.sort()).toEqual(['anak angkat', 'anak tiri', 'cerai'])
  })

  it.each([1, 2, 3])('menata 500 anggota tanpa tumpang tindih (seed %i)', async (seed) => {
    const family = keluargaBesar(500, seed)
    expect(family.persons).toHaveLength(500)
    const start = performance.now()
    const layout = await layoutFamily(elk, family)
    console.log(`500 anggota, seed ${seed}: ${Math.round(performance.now() - start)} ms`)
    check(family, layout)
  }, 30_000)

  it('menerima pohon kosong dan satu orang', async () => {
    expect((await layoutFamily(elk, { persons: [], unions: [], parentChild: [] })).persons.size).toBe(0)
    const one: Family = { persons: [{ id: 'a', fullName: 'A', gender: null, lifeStatus: 'hidup' }], unions: [], parentChild: [] }
    expect((await layoutFamily(elk, one)).persons.size).toBe(1)
  })

  it('tetap menggambar saat orang tua dan anak berada dalam satu blok pasangan', async () => {
    const person = (id: string) => ({ id, fullName: id, gender: null, lifeStatus: 'hidup' as const })
    const layout = await layoutFamily(elk, {
      persons: [person('a'), person('b'), person('c')],
      unions: [{ id: 'ab', partnerIds: ['a', 'b'], status: 'cerai-mati' }, { id: 'ac', partnerIds: ['a', 'c'], status: 'menikah' }],
      parentChild: [{ id: 'bc', parentId: 'b', childId: 'c', type: 'kandung' }],
    })
    expect(layout.lines.some((l) => l.kind === 'anak')).toBe(true)
  })
})

describe('lipat cabang', () => {
  it('meringkas pohon menjadi tiga generasi', () => {
    const family = keluargaUji()
    const hidden = hiddenPersons(family, collapseBelow(family, 3))
    expect([...hidden].sort()).toEqual(['fajar', 'kirana', 'raka'])
  })

  it('menyembunyikan keturunan beserta pasangan mereka', () => {
    const hidden = hiddenPersons(keluargaUji(), new Set(['karta']))
    expect(hidden).toContain('dadang')
    expect(hidden).toContain('lilis')
    expect(hidden).toContain('raka')
    expect(hidden).not.toContain('enok')
    expect(hidden).not.toContain('oyoh')
  })

  it('mempertahankan anak yang masih terhubung lewat cabang terbuka', () => {
    const hidden = hiddenPersons(keluargaUji(), new Set(['dadang']))
    expect(hidden).toContain('yudi')
    expect(hidden).not.toContain('maya')
    expect(hidden).not.toContain('raka')
  })
})
