import { expect, it } from 'vitest'
import { parentsOf, partnersOf, similarNames } from '../src/domain/kerabat'
import { keluargaUji } from './contoh'

const family = keluargaUji()
const ids = (list: { id: string }[]) => list.map((p) => p.id)

it('menemukan pasangan dan orang tua', () => {
  expect(ids(partnersOf(family, 'dadang')).sort()).toEqual(['lilis', 'tuti', 'yayah'])
  expect(ids(parentsOf(family, 'rina')).sort()).toEqual(['dadang', 'yayah'])
})

it('mengenali nama serupa tanpa memedulikan huruf besar dan spasi', () => {
  expect(ids(similarNames(family, ' dadang  WIRANATA '))).toEqual(['dadang'])
  expect(ids(similarNames(family, 'Bu Oyoh'))).toEqual(['oyoh'])
  expect(similarNames(family, 'Da')).toEqual([])
  expect(similarNames(family, 'Belum diketahui')).toEqual([])
})
