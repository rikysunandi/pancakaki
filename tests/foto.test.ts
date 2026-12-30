import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, expect, it } from 'vitest'
import type { Tree } from '../src/data/api'
import { clampCrop, startCrop, zoomCrop } from '../src/domain/potong'
import { callAs, createDatabase, runAs } from './db'

const OWNER = '00000000-0000-4000-8000-000000000001'
const EDITOR = '00000000-0000-4000-8000-000000000002'
const VIEWER = '00000000-0000-4000-8000-000000000003'
const OUTSIDER = '00000000-0000-4000-8000-000000000004'
const PHOTO = '10000000-0000-4000-8000-000000000001'
const OTHER_PHOTO = '10000000-0000-4000-8000-000000000002'

let db: PGlite
let tree: string
let siti: string

const files = (photo: string, folder = tree) => [`${folder}/${photo}.jpg`, `${folder}/${photo}-kecil.jpg`]
const put = (user: string | null, name: string, bucket = 'foto') => runAs(db, user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name])
const upload = async (photo: string, user = OWNER) => { for (const name of files(photo)) await put(user, name) }
const list = (user: string | null) => runAs<{ name: string }>(db, user, 'select name from storage.objects')
const erase = (user: string | null, photo: string) => runAs(db, user, 'delete from storage.objects where name = any($1) returning name', [files(photo)])
const set = (user: string | null, photo: string | null) => callAs(db, user, 'set_photo', { p_person_id: siti, p_photo_id: photo })
const photoOf = async (user: string) => (await callAs<Tree>(db, user, 'get_tree', { p_tree_id: tree })).persons[0]?.photoId
const stale = (user = OWNER) => callAs<string[]>(db, user, 'stale_photos', { p_tree_id: tree })
const age = () => db.exec(`update storage.objects set created_at = now() - interval '2 hours'`)

beforeAll(async () => {
  db = await createDatabase()
  for (const id of [OWNER, EDITOR, VIEWER, OUTSIDER]) await db.query('insert into auth.users values ($1)', [id])
}, 60_000)

beforeEach(async () => {
  await db.exec('delete from public.trees; delete from storage.objects')
  tree = await callAs(db, OWNER, 'create_tree', { p_name: 'Uji' })
  await db.query(`insert into public.memberships values ($1, $2, 'editor'), ($1, $3, 'viewer')`, [tree, EDITOR, VIEWER])
  siti = await callAs(db, OWNER, 'add_person', { p_tree_id: tree, p_person: { fullName: 'Siti' } })
})

it('bucket foto privat dan hanya menerima JPEG kecil', async () => {
  expect((await db.query('select public, file_size_limit, allowed_mime_types from storage.buckets')).rows)
    .toEqual([{ public: false, file_size_limit: 307200, allowed_mime_types: ['image/jpeg'] }])
})

it('pemilik dan editor dapat memasang foto, dan semua anggota pohon melihatnya', async () => {
  await upload(PHOTO, EDITOR)
  await set(EDITOR, PHOTO)
  expect(await photoOf(VIEWER)).toBe(PHOTO)
  expect(await list(VIEWER)).toHaveLength(2)
})

it('orang luar dan pengunjung tidak dapat melihat, mengunggah, atau menghapus', async () => {
  await upload(PHOTO)
  for (const user of [OUTSIDER, null]) {
    expect(await list(user)).toEqual([])
    expect(await erase(user, PHOTO)).toEqual([])
    await expect(put(user, files(OTHER_PHOTO)[0]!)).rejects.toThrow(/row-level security/)
    await expect(set(user, PHOTO)).rejects.toThrow(user ? /tidak boleh mengubahnya/ : /permission denied/)
  }
})

it('pembaca tidak dapat mengunggah, memasang, atau menghapus', async () => {
  await upload(PHOTO)
  await expect(put(VIEWER, files(OTHER_PHOTO)[0]!)).rejects.toThrow(/row-level security/)
  await expect(set(VIEWER, PHOTO)).rejects.toThrow(/tidak boleh mengubahnya/)
  await expect(stale(VIEWER)).rejects.toThrow(/tidak boleh mengubahnya/)
  expect(await erase(VIEWER, PHOTO)).toEqual([])
})

it('menolak nama berkas di luar pola, bucket lain, dan penimpaan', async () => {
  for (const name of [`${tree}/foto.jpg`, `${tree}/../${PHOTO}.jpg`, `${PHOTO}.jpg`, `${tree}/${PHOTO}.svg`, `${tree}/x/${PHOTO}.jpg`]) {
    await expect(put(OWNER, name)).rejects.toThrow(/row-level security/)
  }
  await expect(put(OWNER, files(PHOTO)[0]!, 'lain')).rejects.toThrow()
  await upload(PHOTO)
  expect(await runAs(db, OWNER, `update storage.objects set name = name || 'x' returning name`)).toEqual([])
})

it('foto harus terunggah lengkap di pohon yang sama', async () => {
  await put(OWNER, files(PHOTO)[0]!)
  await expect(set(OWNER, PHOTO)).rejects.toThrow(/belum terunggah/)
  const other = await callAs<string>(db, OWNER, 'create_tree', { p_name: 'Lain' })
  for (const name of files(OTHER_PHOTO, other)) await put(OWNER, name)
  await expect(set(OWNER, OTHER_PHOTO)).rejects.toThrow(/belum terunggah/)
})

it('foto yang dipakai tidak dapat dihapus; foto lama dapat dibersihkan setelah diganti', async () => {
  await upload(PHOTO)
  await set(OWNER, PHOTO)
  expect(await erase(OWNER, PHOTO)).toEqual([])
  await upload(OTHER_PHOTO)
  await set(OWNER, OTHER_PHOTO)
  expect(await stale()).toEqual([])
  await age()
  expect((await stale()).sort()).toEqual(files(PHOTO).sort())
  expect(await erase(OWNER, PHOTO)).toHaveLength(2)
})

it('foto anggota terhapus bertahan selama masa pemulihan', async () => {
  await upload(PHOTO)
  await set(OWNER, PHOTO)
  await age()
  const trash = await callAs(db, OWNER, 'delete_person', { p_person_id: siti })
  expect(await stale()).toEqual([])
  expect(await erase(OWNER, PHOTO)).toEqual([])
  await callAs(db, OWNER, 'restore_trash', { p_trash_id: trash })
  expect(await photoOf(OWNER)).toBe(PHOTO)
  await callAs(db, OWNER, 'delete_person', { p_person_id: siti })
  await db.exec(`update private.trash set deleted_at = now() - interval '31 days'`)
  expect(await stale()).toHaveLength(2)
})

it('mengubah profil tidak melepas foto', async () => {
  await upload(PHOTO)
  await set(OWNER, PHOTO)
  await callAs(db, OWNER, 'update_person', { p_person_id: siti, p_version: 1, p_person: { fullName: 'Siti Aminah' } })
  expect(await photoOf(OWNER)).toBe(PHOTO)
  await set(OWNER, null)
  expect(await photoOf(OWNER)).toBeUndefined()
})

it('membatasi jumlah foto per pohon', async () => {
  await db.query(`insert into storage.objects (bucket_id, name) select 'foto', $1 || '/' || gen_random_uuid() || '.jpg' from generate_series(1, 2000)`, [tree])
  await expect(put(OWNER, files(PHOTO)[0]!)).rejects.toThrow(/row-level security/)
})

it('potongan foto selalu persegi dan berada di dalam gambar', () => {
  const start = startCrop(400, 300)
  expect(start).toEqual({ x: 50, y: 0, side: 300 })
  expect(clampCrop(400, 300, { x: -20, y: 99, side: 300 })).toEqual({ x: 0, y: 0, side: 300 })
  expect(zoomCrop(400, 300, start, 2)).toEqual({ x: 125, y: 75, side: 150 })
  expect(zoomCrop(400, 300, { x: 250, y: 150, side: 150 }, 1)).toEqual({ x: 100, y: 0, side: 300 })
})
