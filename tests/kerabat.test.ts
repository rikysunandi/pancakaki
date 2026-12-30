import { expect, it } from 'vitest'
import { formatDate } from '../src/domain/tanggal'
import { parentsOf, partnersOf, relativesOf, similarNames } from '../src/domain/kerabat'
import { keluargaUji } from './contoh'

const family = keluargaUji()
const ids = (list: { id: string }[]) => list.map((p) => p.id)

it('menemukan pasangan dan orang tua', () => {
  expect(ids(partnersOf(family, 'dadang')).sort()).toEqual(['lilis', 'tuti', 'yayah'])
  expect(ids(parentsOf(family, 'rina')).sort()).toEqual(['dadang', 'yayah'])
})

it('mendata kerabat dekat beserta hubungannya', () => {
  const relatives = relativesOf(family, 'rina')
  expect(relatives.filter((r) => r.kind === 'orang-tua').map((r) => [r.person.id, r.status]).sort()).toEqual([['dadang', 'kandung'], ['yayah', 'kandung']])
  const siblings = relatives.filter((r) => r.kind === 'saudara')
  expect(siblings.length).toBeGreaterThan(0)
  expect(siblings.every((r) => r.person.id !== 'rina' && !r.linkId)).toBe(true)
  expect(new Set(siblings.map((r) => r.person.id)).size).toBe(siblings.length)
})

it('menampilkan tanggal yang tidak lengkap', () => {
  expect(['1960', '1960-05', '1960-05-07'].map((d) => formatDate(d))).toEqual(['1960', 'Mei 1960', '7 Mei 1960'])
  expect(formatDate('1960', true)).toBe('sekitar 1960')
})

it('mengenali nama serupa tanpa memedulikan huruf besar dan spasi', () => {
  expect(ids(similarNames(family, ' dadang  WIRANATA '))).toEqual(['dadang'])
  expect(ids(similarNames(family, 'Bu Oyoh'))).toEqual(['oyoh'])
  expect(similarNames(family, 'Da')).toEqual([])
  expect(similarNames(family, 'Belum diketahui')).toEqual([])
})
