import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Tree } from '../src/data/api'
import { callAs, createDatabase, runAs } from './db'

const OWNER = '00000000-0000-4000-8000-000000000001'
const EDITOR = '00000000-0000-4000-8000-000000000002'
const VIEWER = '00000000-0000-4000-8000-000000000003'
const OUTSIDER = '00000000-0000-4000-8000-000000000004'
const TABLES = ['trees', 'memberships', 'persons', 'unions', 'parent_child', 'person_private']

let db: PGlite
let tree: string
let ibu: string

const add = (args: Record<string, unknown>, user: string | null = OWNER) => callAs<string>(db, user, 'add_person', { p_tree_id: tree, ...args })
const person = (fullName: string, extra = {}) => ({ p_person: { fullName, ...extra } })
const load = (user: string | null = OWNER) => callAs<Tree | null>(db, user, 'get_tree', { p_tree_id: tree })
const names = (t: Tree) => t.persons.map((p) => p.fullName)

beforeAll(async () => {
  db = await createDatabase()
  for (const id of [OWNER, EDITOR, VIEWER, OUTSIDER]) await db.query('insert into auth.users values ($1)', [id])
}, 60_000)

beforeEach(async () => {
  await db.exec('delete from public.trees')
  tree = await callAs(db, OWNER, 'create_tree', { p_name: ' Keluarga Uji ' })
  await db.query(`insert into public.memberships values ($1, $2, 'editor'), ($1, $3, 'viewer')`, [tree, EDITOR, VIEWER])
  ibu = await add(person('Ibu', { birthYear: 1960, lifeStatus: 'hidup', gender: 'P' }))
})

describe('hak akses', () => {
  it('anggota pohon dapat membaca sesuai perannya', async () => {
    for (const [user, role] of [[OWNER, 'owner'], [EDITOR, 'editor'], [VIEWER, 'viewer']] as const) {
      expect(await load(user)).toMatchObject({ name: 'Keluarga Uji', role, persons: [{ fullName: 'Ibu' }] })
    }
  })

  it('orang luar tidak melihat apa pun', async () => {
    expect(await load(OUTSIDER)).toBeNull()
    expect(await callAs(db, OUTSIDER, 'list_trees')).toEqual([])
    for (const table of TABLES) expect(await runAs(db, OUTSIDER, `select * from public.${table}`)).toEqual([])
  })

  it('pengunjung tanpa login ditolak di semua tabel dan fungsi', async () => {
    for (const table of TABLES) await expect(runAs(db, null, `select * from public.${table}`)).rejects.toThrow(/permission denied/)
    await expect(load(null)).rejects.toThrow(/permission denied/)
    await expect(callAs(db, null, 'list_trees')).rejects.toThrow(/permission denied/)
    await expect(callAs(db, null, 'create_tree', { p_name: 'x' })).rejects.toThrow(/permission denied/)
    await expect(add(person('x'), null)).rejects.toThrow(/permission denied/)
    expect(await callAs(db, null, 'ping')).toBe(1)
  })

  it('pembaca dan orang luar tidak dapat mengubah data', async () => {
    for (const user of [VIEWER, OUTSIDER]) {
      await expect(add(person('Penyusup'), user)).rejects.toThrow(/tidak boleh mengubahnya/)
      await expect(callAs(db, user, 'update_person', { p_person_id: ibu, p_version: 1, p_person: { fullName: 'X' } })).rejects.toThrow(/tidak boleh mengubahnya/)
    }
    expect(names((await load())!)).toEqual(['Ibu'])
  })

  it('tidak ada yang dapat menulis langsung ke tabel, termasuk menaikkan perannya sendiri', async () => {
    for (const user of [OWNER, EDITOR, VIEWER, OUTSIDER]) {
      await expect(runAs(db, user, `update public.memberships set role = 'owner'`)).rejects.toThrow(/permission denied/)
      await expect(runAs(db, user, `insert into public.memberships values ('${tree}', '${user}', 'owner')`)).rejects.toThrow(/permission denied/)
      for (const table of TABLES) await expect(runAs(db, user, `delete from public.${table}`)).rejects.toThrow(/permission denied/)
    }
  })

  it('fungsi internal tidak dapat dipanggil langsung', async () => {
    await expect(runAs(db, OUTSIDER, `select private.link_partner('${tree}', '${ibu}', '${ibu}', 'menikah')`)).rejects.toThrow(/permission denied/)
  })

  it('setiap tabel publik memakai RLS', async () => {
    const { rows } = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)
    expect(rows).toEqual([])
  })

  it('tidak dapat menautkan orang dari pohon lain', async () => {
    const lain = await callAs<string>(db, OUTSIDER, 'create_tree', { p_name: 'Lain' })
    const asing = await callAs<string>(db, OUTSIDER, 'add_person', { p_tree_id: lain, ...person('Asing') })
    await expect(add({ p_existing_id: asing, p_anchor_id: ibu, p_relation: 'pasangan' })).rejects.toThrow(/tidak ada lagi/)
  })

  it('membatasi lima pohon per akun', async () => {
    for (let i = 0; i < 4; i++) await callAs(db, OWNER, 'create_tree', { p_name: `P${i}` })
    await expect(callAs(db, OWNER, 'create_tree', { p_name: 'P5' })).rejects.toThrow(/paling banyak 5/)
  })
})

describe('menambah anggota', () => {
  it('menambah pasangan dan anak dari keduanya', async () => {
    const ayah = await add({ ...person('Ayah'), p_anchor_id: ibu, p_relation: 'pasangan' }, EDITOR)
    const anak = await add({ ...person('Anak'), p_anchor_id: ibu, p_relation: 'anak', p_other_parent_id: ayah, p_parent_type: 'angkat' })
    const t = (await load())!
    expect(t.unions).toMatchObject([{ partnerIds: [ibu, ayah], status: 'menikah' }])
    expect(t.parentChild.map((l) => [l.parentId, l.childId, l.type])).toEqual([[ibu, anak, 'angkat'], [ayah, anak, 'angkat']])
  })

  it('membuat orang tua "Belum diketahui" untuk saudara, lalu mengisinya', async () => {
    const paman = await add({ ...person('Paman'), p_anchor_id: ibu, p_relation: 'saudara' })
    let t = (await load())!
    expect(t.persons.filter((p) => p.isPlaceholder)).toHaveLength(1)
    const nenek = await add({ ...person('Nenek'), p_anchor_id: ibu, p_relation: 'orang-tua' })
    const kakek = await add({ ...person('Kakek'), p_anchor_id: ibu, p_relation: 'orang-tua' })
    t = (await load())!
    expect(names(t).sort()).toEqual(['Ibu', 'Kakek', 'Nenek', 'Paman'])
    expect(t.parentChild.filter((l) => l.parentId === nenek).map((l) => l.childId).sort()).toEqual([ibu, paman].sort())
    expect(t.unions).toMatchObject([{ partnerIds: [nenek, kakek], status: 'tidak-diketahui' }])
    await expect(add({ ...person('Ketiga'), p_anchor_id: ibu, p_relation: 'orang-tua' })).rejects.toThrow(/sudah lengkap/)
    expect(names((await load())!)).not.toContain('Ketiga')
  })

  it('menolak lingkaran leluhur, hubungan ganda, dan hubungan dengan diri sendiri', async () => {
    const anak = await add({ ...person('Anak'), p_anchor_id: ibu, p_relation: 'anak' })
    const cucu = await add({ ...person('Cucu'), p_anchor_id: anak, p_relation: 'anak' })
    await expect(add({ p_existing_id: cucu, p_anchor_id: ibu, p_relation: 'orang-tua' })).rejects.toThrow(/leluhur/)
    await expect(add({ p_existing_id: anak, p_anchor_id: ibu, p_relation: 'anak' })).rejects.toThrow(/sudah tercatat/)
    for (const p_relation of ['orang-tua', 'pasangan', 'anak', 'saudara']) {
      await expect(add({ p_existing_id: ibu, p_anchor_id: ibu, p_relation })).rejects.toThrow(/sendiri/)
    }
  })

  it('mengizinkan pernikahan antarsepupu tanpa menggandakan orang', async () => {
    const [a, b] = [await add({ ...person('A'), p_anchor_id: ibu, p_relation: 'anak' }), await add({ ...person('B'), p_anchor_id: ibu, p_relation: 'anak' })]
    const c = await add({ ...person('C'), p_anchor_id: a, p_relation: 'anak' })
    const d = await add({ ...person('D'), p_anchor_id: b, p_relation: 'anak' })
    await add({ p_existing_id: d, p_anchor_id: c, p_relation: 'pasangan' })
    await expect(add({ p_existing_id: c, p_anchor_id: d, p_relation: 'pasangan' })).rejects.toThrow(/sudah tercatat/)
    expect((await load())!.persons).toHaveLength(5)
  })

  it('memeriksa nama dan tahun', async () => {
    await expect(add(person('  '))).rejects.toThrow(/wajib diisi/)
    await expect(add(person('X', { birthYear: 3000 }))).rejects.toThrow(/masa depan/)
    await expect(add(person('X', { lifeStatus: 'wafat', birthYear: 1990, deathYear: 1980 }))).rejects.toThrow(/sebelum tanggal lahir/)
  })
})

it('menolak perubahan yang menimpa perubahan orang lain', async () => {
  const edit = (user: string, fullName: string) => callAs(db, user, 'update_person', { p_person_id: ibu, p_version: 1, p_person: { fullName } })
  await edit(EDITOR, 'Ibu Baru')
  await expect(edit(OWNER, 'Ibu Lama')).rejects.toThrow(/diubah orang lain/)
  expect((await load())!.persons).toMatchObject([{ fullName: 'Ibu Baru', version: 2 }])
})
