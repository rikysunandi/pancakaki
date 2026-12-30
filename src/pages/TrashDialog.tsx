import { useEffect, useState } from 'react'
import { listTrash, restoreTrash, UserError, type Restored, type TrashItem } from '../data/api'
import { useModal } from './useModal'

const DAY = 86_400_000
const messageOf = (e: unknown) => (e instanceof UserError ? e.message : 'Terjadi kesalahan. Coba lagi.')
const daysLeft = (deletedAt: string) => Math.max(1, Math.ceil(30 - (Date.now() - Date.parse(deletedAt)) / DAY))

export function TrashDialog({ treeId, onClose, onRestored }: { treeId: string; onClose: () => void; onRestored: (label: string, result: Restored) => void }) {
  const dialog = useModal()
  const [items, setItems] = useState<TrashItem[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    listTrash(treeId).then((list) => current && setItems(list), (e: unknown) => current && setError(messageOf(e)))
    return () => {
      current = false
    }
  }, [treeId])

  const restore = async (item: TrashItem) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      onRestored(item.label, await restoreTrash(item.id))
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="judul-terhapus" onCancel={(e) => { e.preventDefault(); onClose() }}>
      <div className="profil">
        <h2 id="judul-terhapus">Baru dihapus</h2>
        <p>Data dapat dipulihkan selama 30 hari, lalu dihapus permanen.</p>
        {!items && !error && <p role="status">Memuat daftar…</p>}
        {items?.length === 0 && <p>Tidak ada anggota atau hubungan yang dihapus.</p>}
        {items && items.length > 0 && (
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <span>{item.label}<small>{daysLeft(item.deletedAt)} hari lagi</small></span>
                <button type="button" disabled={busy} aria-label={`Pulihkan ${item.label}`} onClick={() => void restore(item)}>Pulihkan</button>
              </li>
            ))}
          </ul>
        )}
        {error && <p role="alert" className="galat">{error}</p>}
        <div className="tindakan"><button type="button" onClick={onClose}>Tutup</button></div>
      </div>
    </dialog>
  )
}
