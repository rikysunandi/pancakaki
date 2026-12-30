import { createContext, useEffect, useState } from 'react'
import { supabase } from '../auth/supabase'
import { call, UserError, type Tree } from './api'

const BUCKET = 'foto'
const LINK_SECONDS = 3600
const NONE: ReadonlyMap<string, string> = new Map()

const largePath = (treeId: string, photoId: string) => `${treeId}/${photoId}.jpg`
const smallPath = (treeId: string, photoId: string) => `${treeId}/${photoId}-kecil.jpg`
const bucket = () => {
  if (!supabase) throw new UserError('Koneksi ke server belum diatur.')
  return supabase.storage.from(BUCKET)
}

/** Alamat sementara foto kecil, menurut id foto. */
export const PhotoLinks = createContext(NONE)

async function sign(treeId: string, photoIds: string[]): Promise<Map<string, string>> {
  const { data, error } = await bucket().createSignedUrls(photoIds.map((id) => smallPath(treeId, id)), LINK_SECONDS)
  if (error) throw error
  const links = new Map(data.map(({ path, signedUrl }) => [path, signedUrl]))
  return new Map(photoIds.flatMap((id) => {
    const link = links.get(smallPath(treeId, id))
    return link ? [[id, link] as const] : []
  }))
}

/** Bila gagal, bagan tetap tampil dengan inisial nama. */
export function usePhotoLinks(tree: Tree): ReadonlyMap<string, string> {
  const [links, setLinks] = useState(NONE)
  const wanted = tree.persons.flatMap((p) => p.photoId ?? []).sort().join()
  useEffect(() => {
    if (!wanted) return
    let current = true
    const load = () => sign(tree.id, wanted.split(',')).then((next) => current && setLinks(next), console.error)
    void load()
    // Diperbarui sebelum kedaluwarsa agar kartu yang baru terlihat tetap berfoto.
    const timer = setInterval(() => void load(), (LINK_SECONDS - 600) * 1000)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [tree.id, wanted])
  return links
}

export async function largePhotoLink(treeId: string, photoId: string): Promise<string> {
  const { data, error } = await bucket().createSignedUrl(largePath(treeId, photoId), LINK_SECONDS)
  if (error) throw error
  return data.signedUrl
}

const setPhoto = (personId: string, photoId: string | null) => call<null>('set_photo', { p_person_id: personId, p_photo_id: photoId })

/** Foto yang gagal terhapus di sini akan dibuang oleh `cleanPhotos` pada kunjungan berikutnya. */
async function discard(treeId: string, photoId: string | undefined) {
  if (!photoId) return
  const { error } = await bucket().remove([largePath(treeId, photoId), smallPath(treeId, photoId)])
  if (error) console.error(error)
}

export async function savePhoto(treeId: string, personId: string, oldPhotoId: string | undefined, photo: { large: Blob; small: Blob }) {
  const id = crypto.randomUUID()
  const options = { contentType: 'image/jpeg', cacheControl: '31536000' }
  const results = await Promise.all([
    bucket().upload(largePath(treeId, id), photo.large, options),
    bucket().upload(smallPath(treeId, id), photo.small, options),
  ])
  const failed = results.find((r) => r.error)?.error
  if (failed) {
    console.error(failed)
    throw new UserError('Foto gagal diunggah. Periksa koneksi Anda, lalu coba lagi.')
  }
  await setPhoto(personId, id)
  await discard(treeId, oldPhotoId)
}

export async function removePhoto(treeId: string, personId: string, photoId: string) {
  await setPhoto(personId, null)
  await discard(treeId, photoId)
}

/** Membuang berkas yang tidak dipakai lagi. SQL tidak dapat menghapus berkas, jadi dikerjakan lewat aplikasi. */
export async function cleanPhotos(treeId: string) {
  const names = await call<string[]>('stale_photos', { p_tree_id: treeId })
  if (names.length) await bucket().remove(names)
}
