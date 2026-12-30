import { useEffect, useState } from 'react'
import { deleteLink, deletePerson, getSensitive, updateLink, UserError, type Sensitive, type Tree } from '../data/api'
import { largePhotoLink, removePhoto } from '../data/photos'
import { relativesOf, type Relative } from '../domain/kerabat'
import { LIFE_STATUSES, PARENT_TYPES, UNION_STATUSES } from '../domain/label'
import { formatDate } from '../domain/tanggal'
import { useModal } from './useModal'

interface Props {
  tree: Tree
  personId: string
  onClose: () => void
  onOpen: (personId: string) => void
  onEdit: () => void
  onPhoto: () => void
  onChanged: () => Promise<void>
  onDeleted: (text: string, trashId: string) => void
}

const KINDS: [Relative['kind'], string][] = [['orang-tua', 'Orang tua'], ['pasangan', 'Pasangan'], ['anak', 'Anak'], ['saudara', 'Saudara']]
const messageOf = (e: unknown) => (e instanceof UserError ? e.message : 'Terjadi kesalahan. Coba lagi.')

function Rows({ rows }: { rows: [string, string | null | undefined][] }) {
  const filled = rows.filter(([, value]) => value)
  return filled.length > 0 && <dl>{filled.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}

function Photo({ treeId, photoId, name }: { treeId: string; photoId: string; name: string }) {
  const [link, setLink] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    largePhotoLink(treeId, photoId).then((url) => current && setLink(url), () => current && setFailed(true))
    return () => {
      current = false
    }
  }, [treeId, photoId])
  if (failed) return <p role="alert">Foto gagal dimuat. Tutup lalu buka lagi profil ini.</p>
  return <div className="foto">{link && <img src={link} alt={`Foto ${name}`} width={800} height={800} onError={() => setFailed(true)} />}</div>
}

/** Nilai utuh hanya hidup di komponen ini, jadi hilang begitu profil ditutup atau berganti. */
function PrivateData({ personId, canReveal, birthApprox }: { personId: string; canReveal: boolean; birthApprox: boolean }) {
  const [masked, setMasked] = useState<Sensitive | null>(null)
  const [open, setOpen] = useState<Sensitive | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    getSensitive(personId, false).then((data) => current && setMasked(data), (e: unknown) => current && setError(messageOf(e)))
    return () => {
      current = false
    }
  }, [personId])

  const reveal = async () => {
    setBusy(true)
    setError(null)
    try {
      setOpen(await getSensitive(personId, true))
    } catch (e) {
      setError(messageOf(e))
    }
    setBusy(false)
  }

  const data = open ?? masked
  const empty = data && !Object.values(data).some(Boolean)
  return (
    <section>
      <h3>Data pribadi</h3>
      {!data && !error && <p role="status">Memuat data pribadi…</p>}
      {empty && <p>Belum diisi.</p>}
      {data && (
        <Rows rows={[
          ['Lahir', data.birthDate && formatDate(data.birthDate, birthApprox)], ['Telepon', data.phone], ['Email', data.email],
          ['Alamat', data.address], ['Kota/kabupaten', data.city], ['Catatan', data.notes],
        ]} />
      )}
      {error && <p role="alert" className="galat">{error}</p>}
      {canReveal && data && !empty && (
        open
          ? <button type="button" onClick={() => setOpen(null)}>Sembunyikan</button>
          : <button type="button" disabled={busy} onClick={() => void reveal()}>{busy ? 'Membuka…' : 'Tampilkan'}</button>
      )}
    </section>
  )
}

export function ProfileDialog({ tree, personId, onClose, onOpen, onEdit, onPhoto, onChanged, onDeleted }: Props) {
  const dialog = useModal()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const person = tree.persons.find((p) => p.id === personId)
  const canEdit = tree.role !== 'viewer'
  const relatives = relativesOf(tree, personId)

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(messageOf(e))
    }
    setBusy(false)
  }

  const removePerson = () => {
    if (!person) return
    const linked = relatives.filter((r) => r.linkId).map((r) => `${r.person.fullName} (${KINDS.find(([k]) => k === r.kind)![1].toLowerCase()})`)
    const effect = linked.length ? `\n\nHubungan yang ikut terputus: ${linked.join(', ')}. Kerabatnya sendiri tidak terhapus.` : ''
    if (confirm(`Hapus ${person.fullName}?${effect}\n\nData ini dapat dipulihkan selama 30 hari.`)) {
      void run(async () => onDeleted(`${person.fullName} dihapus.`, await deletePerson(personId)))
    }
  }
  const erasePhoto = () => {
    const photoId = person?.photoId
    if (photoId && confirm(`Hapus foto ${person.fullName}? Foto tidak dapat dipulihkan.`)) {
      void run(async () => { await removePhoto(tree.id, personId, photoId); await onChanged() })
    }
  }
  const removeLink = (relative: Relative) => {
    if (person && relative.linkId && confirm(`Putuskan hubungan ${person.fullName} dan ${relative.person.fullName}? Keduanya tetap ada di pohon.`)) {
      const id = relative.linkId
      void run(async () => onDeleted(`Hubungan dengan ${relative.person.fullName} diputuskan.`, await deleteLink(id)))
    }
  }

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="judul-profil" onCancel={(e) => { e.preventDefault(); onClose() }}>
      <div className="profil">
        {!person ? <h2 id="judul-profil">Anggota ini sudah tidak ada</h2> : (
          <>
            <h2 id="judul-profil">{person.fullName}</h2>
            {person.isPlaceholder ? <p>Orangnya belum diketahui. Pilih "Lengkapi" untuk mengisi datanya.</p> : (
              <>
                {person.photoId && <Photo key={person.photoId} treeId={tree.id} photoId={person.photoId} name={person.fullName} />}
                {canEdit && (
                  <div className="tombol-foto">
                    <button type="button" disabled={busy} onClick={onPhoto}>{person.photoId ? 'Ganti foto' : 'Tambah foto'}</button>
                    {person.photoId && <button type="button" disabled={busy} onClick={erasePhoto}>Hapus foto</button>}
                  </div>
                )}
                <Rows rows={[
                  ['Nama panggilan', person.nickname],
                  ['Jenis kelamin', person.gender && (person.gender === 'L' ? 'Laki-laki' : 'Perempuan')],
                  ['Status', LIFE_STATUSES[person.lifeStatus]],
                  ['Pernikahan', person.neverMarried && !relatives.some((r) => r.kind === 'pasangan') ? 'Belum menikah' : null],
                  ['Tempat lahir', person.birthPlace],
                  ['Wafat', person.deathDate && formatDate(person.deathDate, person.deathApprox)],
                  ['Tempat wafat', person.deathPlace],
                  ['Pemakaman', person.burialPlace],
                  ['Pekerjaan', person.occupation],
                ]} />
                <PrivateData key={`${personId}/${person.version}/${tree.role}`} personId={personId} canReveal={canEdit} birthApprox={Boolean(person.birthApprox)} />
              </>
            )}
            {KINDS.map(([kind, title]) => {
              const list = relatives.filter((r) => r.kind === kind)
              return list.length > 0 && (
                <section key={kind}>
                  <h3>{title}</h3>
                  <ul>
                    {list.map((r) => {
                      const labels = kind === 'pasangan' ? UNION_STATUSES : PARENT_TYPES
                      return (
                        <li key={r.linkId ?? r.person.id}>
                          <button type="button" className="tautan" onClick={() => onOpen(r.person.id)}>{r.person.fullName}</button>
                          {r.linkId && (canEdit ? (
                            <span className="hubungan">
                              <select aria-label={`Status hubungan dengan ${r.person.fullName}`} value={r.status} disabled={busy}
                                onChange={(e) => { const value = e.target.value; void run(async () => { await updateLink(r.linkId!, value); await onChanged() }) }}>
                                {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                              </select>
                              <button type="button" disabled={busy} aria-label={`Putuskan hubungan dengan ${r.person.fullName}`} onClick={() => removeLink(r)}>Putuskan</button>
                            </span>
                          ) : <span>{(labels as Record<string, string>)[r.status!]}</span>)}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
          </>
        )}
        {error && <p role="alert" className="galat">{error}</p>}
        <div className="tindakan">
          {person && canEdit && <button type="button" className="hapus" disabled={busy} onClick={removePerson}>Hapus</button>}
          <button type="button" onClick={onClose}>Tutup</button>
          {person && canEdit && <button type="button" className="utama" disabled={busy} onClick={onEdit}>{person.isPlaceholder ? 'Lengkapi' : 'Ubah'}</button>}
        </div>
      </div>
    </dialog>
  )
}
