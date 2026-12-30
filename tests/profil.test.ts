import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Tree } from '../src/data/api'
import { callAs, createDatabase, runAs } from './db'

const OWNER = '00000000-0000-4000-8000-000000000001'
const VIEWER = '00000000-0000-4000-8000-000000000003'
const OUTSIDER = '00000000-0000-4000-8000-000000000004'
const SECRETS = { phone: '0812-3456-7890', email: 'siti@contoh.test', address: 'Jl. Rahasia 12', notes: 'Catatan rahasia', birthDate: '1960-05-17' }

let db: PGlite
let tree: string
let ibu: string

const add = (args: Record<string, unknown>) => callAs<string>(db, OWNER, 'add_person', { p_tree_id: tree, ...args })
const relative = (fullName: string, anchor: string, relation: string, extra = {}) => add({ p_person: { fullName }, p_anchor_id: anchor, p_relation: relation, ...extra })
const load = () => callAs<Tree>(db, OWNER, 'get_tree', { p_tree_id: tree })
const update = (person: object, version = 1) => callAs(db, OWNER, 'update_person', { p_person_id: ibu, p_version: version, p_person: person })
const sensitive = (user: string | null, reveal: boolean) => callAs<Record<string, string | null>>(db, user, 'get_sensitive', { p_person_id: ibu, p_reveal: reveal })
const remove = (id: string) => callAs<string>(db, OWNER, 'delete_person', { p_person_id: id })
const restore = (id: string) => callAs<{ personId: string | null; skipped: number }>(db, OWNER, 'restore_trash', { p_trash_id: id })
const shape = (t: Tree) => ({
  persons: t.persons.map((p) => p.fullName).sort(),
  unions: t.unions.map((u) => [...u.partnerIds].sort().join() + u.status).sort(),
  links: t.parentChild.map((l) => l.parentId + l.childId + l.type).sort(),
})

beforeAll(async () => {
  db = await createDatabase()
  for (const id of [OWNER, VIEWER, OUTSIDER]) await db.query('insert into auth.users values ($1)', [id])
}, 60_000)

beforeEach(async () => {
  await db.exec('delete from public.trees')
  tree = await callAs(db, OWNER, 'create_tree', { p_name: 'Uji' })
  await db.query(`insert into public.memberships values ($1, $2, 'viewer')`, [tree, VIEWER])
  ibu = await add({ p_person: { fullName: 'Siti', lifeStatus: 'hidup', city: 'Bandung', ...SECRETS } })
})

describe('data sensitif', () => {
  it('pembaca hanya menerima versi tersamar', async () => {
    expect(await sensitive(VIEWER, false)).toEqual({
      birthDate: '1960', phone: '••••••••7890', email: 's••••@••••', address: 'Disembunyikan', city: 'Bandung', notes: 'Disembunyikan',
    })
    await expect(sensitive(VIEWER, true)).rejects.toThrow(/tidak boleh membukanya/)
    expect(await runAs(db, VIEWER, 'select * from public.person_private')).toEqual([])
  })

  it('tidak ada nilai utuh di seluruh data yang diterima pembaca', async () => {
    const received = JSON.stringify([
      await callAs(db, VIEWER, 'get_tree', { p_tree_id: tree }),
      await callAs(db, VIEWER, 'list_trees'),
      await sensitive(VIEWER, false),
      await runAs(db, VIEWER, 'select * from public.persons'),
    ])
    for (const secret of Object.values(SECRETS)) expect(received).not.toContain(secret)
  })

  it('pemilik juga melihat versi tersamar sampai memintanya', async () => {
    expect((await sensitive(OWNER, false)).phone).toBe('••••••••7890')
    expect(await sensitive(OWNER, true)).toMatchObject(SECRETS)
  })

  it('orang luar, pengunjung, dan pembaca ditolak di fungsi lain', async () => {
    await expect(sensitive(OUTSIDER, false)).rejects.toThrow(/tidak boleh membukanya/)
    await expect(sensitive(null, false)).rejects.toThrow(/permission denied/)
    const trash = await remove(await relative('Salah', ibu, 'anak'))
    const link = (await relative('Ayah', ibu, 'pasangan'), (await load()).unions[0]!.id)
    for (const user of [VIEWER, OUTSIDER, null]) {
      for (const [name, args] of [
        ['export_tree', { p_tree_id: tree }], ['list_trash', { p_tree_id: tree }], ['restore_trash', { p_trash_id: trash }],
        ['delete_person', { p_person_id: ibu }], ['delete_link', { p_link_id: link }], ['update_link', { p_link_id: link, p_value: 'menikah' }],
      ] as const) await expect(callAs(db, user, name, args)).rejects.toThrow(user ? /tidak boleh mengubahnya/ : /permission denied/)
    }
    await expect(runAs(db, OWNER, 'select * from private.trash')).rejects.toThrow(/permission denied/)
  })

  it('nomor pendek disamarkan seluruhnya, dan tanggal lahir orang wafat ditampilkan', async () => {
    await update({ phone: '12345', lifeStatus: 'wafat', deathDate: '2011-02' })
    expect(await sensitive(VIEWER, false)).toMatchObject({ phone: '••••••••', birthDate: '1960-05-17' })
  })
})

describe('mengubah profil', () => {
  it('mempertahankan isian yang tidak dikirim dan mengosongkan yang bernilai null', async () => {
    await update({ nickname: 'Teh Siti', phone: null })
    expect(await sensitive(OWNER, true)).toMatchObject({ ...SECRETS, phone: null })
    expect((await load()).persons[0]).toMatchObject({ fullName: 'Siti', nickname: 'Teh Siti', birthYear: 1960, version: 2 })
  })

  it('masih menerima kiriman dari versi aplikasi sebelumnya', async () => {
    await update({ fullName: 'Siti', gender: null, lifeStatus: 'hidup', birthYear: 1961 })
    expect((await sensitive(OWNER, true)).birthDate).toBe('1961')
  })

  it.each([
    [{ birthDate: '2001-02-30' }, /kalender/], [{ birthDate: '17-05-1960' }, /tidak dikenali/], [{ birthDate: '2999' }, /masa depan/],
    [{ lifeStatus: 'wafat', deathDate: '1960-04' }, /sebelum tanggal lahir/], [{ email: 'siti' }, /belum lengkap/], [{ phone: 'telepon' }, /hanya boleh/],
    [{ notes: 'x'.repeat(2001) }, /maksimal/],
  ])('menolak %j', async (person, message) => {
    await expect(update(person)).rejects.toThrow(message)
    expect((await load()).persons[0]!.version).toBe(1)
  })

  it('menerima wafat pada tahun yang sama dengan lahir', async () => {
    await update({ lifeStatus: 'wafat', deathDate: '1960' })
    expect((await load()).persons[0]).toMatchObject({ deathYear: 1960 })
  })

  it('mengubah status hubungan', async () => {
    await relative('Ayah', ibu, 'pasangan')
    const link = (await load()).unions[0]!.id
    await callAs(db, OWNER, 'update_link', { p_link_id: link, p_value: 'cerai-hidup' })
    expect((await load()).unions[0]!.status).toBe('cerai-hidup')
    await expect(callAs(db, OWNER, 'update_link', { p_link_id: link, p_value: 'kandung' })).rejects.toThrow(/tidak dikenal/)
  })
})

describe('hapus dan pulihkan', () => {
  it('mengembalikan orang beserta data sensitif dan semua hubungannya', async () => {
    const ayah = await relative('Ayah', ibu, 'pasangan')
    await relative('Anak', ibu, 'anak', { p_other_parent_id: ayah })
    const before = shape(await load())
    const trash = await remove(ibu)
    expect(shape(await load())).toMatchObject({ persons: ['Anak', 'Ayah'], unions: [] })
    expect(await callAs(db, OWNER, 'list_trash', { p_tree_id: tree })).toMatchObject([{ id: trash, label: 'Siti', isPerson: true }])
    expect(await restore(trash)).toEqual({ personId: ibu, skipped: 0 })
    expect(shape(await load())).toEqual(before)
    expect(await sensitive(OWNER, true)).toMatchObject(SECRETS)
    await expect(restore(trash)).rejects.toThrow()
  })

  it.each([[[0, 1]], [[1, 0]]])('memulihkan dua kerabat yang sama-sama terhapus, urutan %j', async (order) => {
    const ayah = await relative('Ayah', ibu, 'pasangan')
    const before = shape(await load())
    const trash = [await remove(ibu), await remove(ayah)]
    for (const i of order) expect((await restore(trash[i]!)).skipped).toBe(0)
    expect(shape(await load())).toEqual(before)
  })

  it('melewati hubungan yang tidak lagi sah', async () => {
    const lama = await relative('Ayah Lama', ibu, 'orang-tua')
    const trash = await remove(lama)
    await relative('Ayah', ibu, 'orang-tua')
    await relative('Nenek', ibu, 'orang-tua')
    expect(await restore(trash)).toEqual({ personId: lama, skipped: 1 })
    expect((await load()).parentChild).toHaveLength(2)
  })

  it('menghapus hubungan tanpa menghapus orangnya', async () => {
    await relative('Ayah', ibu, 'pasangan')
    const trash = await callAs<string>(db, OWNER, 'delete_link', { p_link_id: (await load()).unions[0]!.id })
    expect(shape(await load())).toMatchObject({ persons: ['Ayah', 'Siti'], unions: [] })
    expect(await restore(trash)).toEqual({ personId: null, skipped: 0 })
    expect((await load()).unions).toHaveLength(1)
  })

  it('membuang data yang terhapus lebih dari 30 hari', async () => {
    const trash = await remove(ibu)
    await db.exec(`update private.trash set deleted_at = now() - interval '31 days'`)
    expect(await callAs(db, OWNER, 'list_trash', { p_tree_id: tree })).toEqual([])
    await expect(restore(trash)).rejects.toThrow()
    expect(await callAs(db, null, 'ping')).toBe(1)
    expect((await db.query('select 1 from private.trash')).rows).toEqual([])
  })
})

it('cadangan memuat data lengkap', async () => {
  expect(await callAs(db, OWNER, 'export_tree', { p_tree_id: tree })).toMatchObject({
    format: 'pancakaki', schemaVersion: 1, persons: [{ id: ibu, fullName: 'Siti', city: 'Bandung', ...SECRETS }],
  })
})

it('migrasi mempertahankan data dari bagian 1', async () => {
  let id = ''
  const old = await createDatabase(async (base, index) => {
    if (index !== 0) return
    await base.query('insert into auth.users values ($1)', [OWNER])
    const p_tree_id = await callAs<string>(base, OWNER, 'create_tree', { p_name: 'Lama' })
    id = await callAs<string>(base, OWNER, 'add_person', { p_tree_id, p_person: { fullName: 'Karta', lifeStatus: 'wafat', birthYear: 1928, deathYear: 1996 } })
  })
  const [{ id: treeId }] = await callAs<[{ id: string }]>(old, OWNER, 'list_trees')
  expect((await callAs<Tree>(old, OWNER, 'get_tree', { p_tree_id: treeId })).persons).toMatchObject([{ id, fullName: 'Karta', birthYear: 1928, deathDate: '1996' }])
  expect(await callAs(old, OWNER, 'get_sensitive', { p_person_id: id })).toMatchObject({ birthDate: '1928' })
}, 60_000)
