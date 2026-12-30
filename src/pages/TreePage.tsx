import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Account } from '../auth/Account'
import { FamilyChart } from '../chart/FamilyChart'
import { CARD_HEIGHT, CARD_WIDTH } from '../chart/layout'
import { lifeSpan } from '../chart/PersonCard'
import { useFit } from '../chart/useFit'
import { useLayout } from '../chart/useLayout'
import { exportTree, getTree, restoreTrash, UserError, type Restored, type Tree } from '../data/api'
import { cleanPhotos, PhotoLinks, usePhotoLinks } from '../data/photos'
import { parentsOf } from '../domain/kerabat'
import type { Family } from '../domain/types'
import { collapseBelow, hiddenPersons } from '../domain/visibility'
import { PersonDialog, type DialogTarget } from './PersonDialog'
import { PhotoDialog } from './PhotoDialog'
import { ProfileDialog } from './ProfileDialog'
import { TrashDialog } from './TrashDialog'

type OpenDialog = DialogTarget | { mode: 'profil' | 'foto'; id: string } | { mode: 'terhapus' }
interface Notice {
  text: string
  trash?: { id: string; label: string }
}

const UNDO_TIME = 10_000
const messageOf = (e: unknown) => (e instanceof UserError ? e.message : 'Terjadi kesalahan. Coba lagi.')

function download(name: string, data: object) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const NONE: ReadonlySet<string> = new Set()
const LARGE_FAMILY = 100
const SUMMARY_GENERATIONS = 3
const initialCollapse = (family: Family) => (family.persons.length > LARGE_FAMILY ? collapseBelow(family, SUMMARY_GENERATIONS) : NONE)
const animate = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350)

export function TreePage({ treeId, email }: { treeId: string; email: string }) {
  const [tree, setTree] = useState<Tree | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const requested = useRef(0)

  const reload = useCallback(async () => {
    const request = ++requested.current
    try {
      const next = await getTree(treeId)
      if (request !== requested.current) return
      setTree(next)
      setError(null)
    } catch (e) {
      if (request === requested.current) setError(messageOf(e))
    }
  }, [treeId])

  useEffect(() => {
    void reload()
    return () => {
      requested.current++
    }
  }, [reload])

  return (
    <div className="aplikasi">
      <header>
        <a href="#/">Semua pohon</a>
        <h1>{tree?.name ?? 'Pancakaki'}</h1>
        <Account email={email} />
      </header>
      {tree ? (
        <ReactFlowProvider>
          <TreeView tree={tree} reload={reload} loadError={error} />
        </ReactFlowProvider>
      ) : (
        <main>
          <div className="pesan">
            {error ? (
              <p role="alert">{error} <button type="button" onClick={() => void reload()}>Coba lagi</button></p>
            ) : tree === null ? (
              <p role="alert">Pohon ini tidak ditemukan, atau akun Anda tidak punya akses.</p>
            ) : (
              <p role="status">Memuat pohon…</p>
            )}
          </div>
        </main>
      )}
    </div>
  )
}

function TreeView({ tree, reload, loadError }: { tree: Tree; reload: () => Promise<void>; loadError: string | null }) {
  const [collapsed, setCollapsed] = useState(() => initialCollapse(tree))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [centerId, setCenterId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [revealId, setRevealId] = useState<string | null>(null)
  const flow = useReactFlow()
  const main = useRef<HTMLElement>(null)
  const fit = useFit(main)

  const hidden = useMemo(() => hiddenPersons(tree, collapsed), [tree, collapsed])
  const { state, error } = useLayout(tree, hidden)
  const selected = tree.persons.find((p) => p.id === selectedId)
  const canEdit = tree.role !== 'viewer'
  const photoLinks = usePhotoLinks(tree)

  useEffect(() => {
    if (canEdit) cleanPhotos(tree.id).catch(console.error)
  }, [canEdit, tree.id])

  const toggle = useCallback((id: string) => {
    setSelectedId(id)
    setCollapsed((old) => {
      const next = new Set(old)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])

  const show = useCallback((id: string) => {
    const at = state?.layout.persons.get(id)
    if (!at) return false
    void flow.setCenter(at.x + CARD_WIDTH / 2, at.y + CARD_HEIGHT / 2, { zoom: 1, duration: animate() })
    return true
  }, [flow, state])

  // Anggota yang baru disimpan ditampilkan setelah datanya dimuat dan bagan selesai ditata.
  useEffect(() => {
    if (!revealId || state?.family !== tree || !tree.persons.some((p) => p.id === revealId)) return
    const parents = parentsOf(tree, revealId).map((p) => p.id)
    if (parents.some((id) => collapsed.has(id))) {
      setCollapsed(new Set([...collapsed].filter((id) => !parents.includes(id))))
      return
    }
    const frame = requestAnimationFrame(() => {
      if (show(revealId)) setRevealId(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [revealId, state, tree, collapsed, show])

  const saved = async (id: string) => {
    setDialog(null)
    setSelectedId(id)
    if (dialog?.mode === 'tambah') setRevealId(id)
    await reload()
  }
  const closeDialog = () => {
    setDialog(null)
    void reload()
  }

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), UNDO_TIME)
    return () => clearTimeout(timer)
  }, [notice])

  const deleted = (text: string, id: string) => {
    setDialog(null)
    setNotice({ text, trash: { id, label: text } })
    void reload()
  }
  const restored = async (label: string, { personId, skipped }: Restored) => {
    setDialog(null)
    setNotice({ text: skipped ? `${label} dipulihkan, tetapi ${skipped} hubungan tidak dapat dikembalikan.` : `${label} dipulihkan.` })
    if (personId) {
      setSelectedId(personId)
      setRevealId(personId)
    }
    await reload()
  }
  const undo = async (id: string) => {
    setNotice(null)
    try {
      await restored('Data', await restoreTrash(id))
    } catch (e) {
      setNotice({ text: messageOf(e) })
    }
  }
  const backup = async () => {
    if (!confirm('Berkas cadangan memuat seluruh data keluarga, termasuk telepon, alamat, dan catatan. Foto belum ikut diunduh. Simpan di tempat yang aman dan jangan dibagikan. Lanjutkan?')) return
    try {
      download(`pancakaki-${tree.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${new Date().toLocaleDateString('sv')}.json`, await exportTree(tree.id))
    } catch (e) {
      setNotice({ text: messageOf(e) })
    }
  }

  const dialogPerson = dialog && 'id' in dialog ? tree.persons.find((p) => p.id === dialog.id) : undefined

  return (
    <>
      <main ref={main}>
        {state && tree.persons.length > 0 && (
          <PhotoLinks value={photoLinks}>
            <FamilyChart
              family={tree} state={state} collapsed={collapsed} selectedId={selectedId} centerId={centerId}
              onSelect={setSelectedId} onToggle={toggle} fit={fit}
            />
          </PhotoLinks>
        )}
        {tree.persons.length === 0 && (
          <div className="pesan">
            {canEdit ? (
              <div>
                <p>Pohon ini masih kosong. Mulai dari siapa saja, misalnya diri Anda atau leluhur tertua yang diketahui.</p>
                <button type="button" className="utama" onClick={() => setDialog({ mode: 'tambah', anchor: null })}>Tambah anggota pertama</button>
              </div>
            ) : <p>Pohon ini masih kosong.</p>}
          </div>
        )}
        {!state && !error && tree.persons.length > 0 && <p className="pesan" role="status">Menata bagan…</p>}
        {error && <p className="pesan" role="alert">Bagan gagal ditata. Muat ulang halaman untuk mencoba lagi.</p>}
        {loadError && <p className="gagal-muat" role="alert">Data terbaru gagal dimuat. <button type="button" onClick={() => void reload()}>Coba lagi</button></p>}

        {notice && (
          <p className="pemberitahuan" role="status">
            {notice.text}
            {notice.trash && <button type="button" onClick={() => void undo(notice.trash!.id)}>Batalkan</button>}
          </p>
        )}

        {selected && state?.layout.persons.has(selected.id) && (
          <section className="rincian" aria-label="Anggota terpilih">
            <div>
              <h2>{selected.fullName}</h2>
              {!selected.isPlaceholder && <p>{lifeSpan(selected)}</p>}
            </div>
            <div className="tombol">
              {canEdit && <button type="button" className="utama" onClick={() => setDialog({ mode: 'tambah', anchor: selected })}>Tambah keluarga</button>}
              <button type="button" onClick={() => setDialog({ mode: 'profil', id: selected.id })}>Profil</button>
              <button type="button" onClick={() => { setCenterId(selected.id); show(selected.id) }}>Pusatkan</button>
            </div>
          </section>
        )}

        {tree.persons.length > 0 && (
          <div className="kontrol" role="group" aria-label="Kontrol tampilan">
            <button type="button" onClick={() => setCollapsed(collapsed.size ? NONE : collapseBelow(tree, SUMMARY_GENERATIONS))}>
              {collapsed.size ? 'Buka semua' : 'Ringkas'}
            </button>
            <button type="button" aria-label="Perbesar" onClick={() => void flow.zoomIn({ duration: animate() / 2 })}>+</button>
            <button type="button" aria-label="Perkecil" onClick={() => void flow.zoomOut({ duration: animate() / 2 })}>−</button>
            <button type="button" onClick={() => state && fit(state.layout, animate())}>Paskan</button>
          </div>
        )}
      </main>
      <footer>
        <ul aria-label="Keterangan garis">
          {(['kandung', 'angkat', 'tiri'] as const).map((type) => (
            <li key={type}><svg viewBox="0 0 36 4" aria-hidden="true"><path className={`garis ${type}`} d="M0,2H36" /></svg>{type[0]!.toUpperCase() + type.slice(1)}</li>
          ))}
        </ul>
        {canEdit && (
          <details className="menu" onClick={(e) => { if (e.target instanceof HTMLButtonElement) e.currentTarget.open = false }}>
            <summary>Kelola data</summary>
            <div>
              {tree.persons.length > 0 && <button type="button" onClick={() => setDialog({ mode: 'tambah', anchor: null })}>Tambah tanpa hubungan</button>}
              <button type="button" onClick={() => setDialog({ mode: 'terhapus' })}>Baru dihapus</button>
              {tree.persons.length > 0 && <button type="button" onClick={() => void backup()}>Unduh cadangan</button>}
            </div>
          </details>
        )}
      </footer>
      {(dialog?.mode === 'tambah' || dialog?.mode === 'ubah') && (
        <PersonDialog tree={tree} target={dialog} onClose={closeDialog} onSaved={(id) => void saved(id)} />
      )}
      {dialog?.mode === 'profil' && (
        <ProfileDialog
          key={dialog.id} tree={tree} personId={dialog.id} onClose={() => setDialog(null)} onChanged={reload} onDeleted={deleted}
          onPhoto={() => setDialog({ mode: 'foto', id: dialog.id })}
          onOpen={(id) => { setSelectedId(id); setRevealId(id); setDialog({ mode: 'profil', id }) }}
          onEdit={() => dialogPerson && setDialog({ mode: 'ubah', person: dialogPerson })}
        />
      )}
      {dialog?.mode === 'foto' && dialogPerson && (
        <PhotoDialog
          tree={tree} person={dialogPerson} onClose={() => setDialog({ mode: 'profil', id: dialogPerson.id })}
          onSaved={() => { setDialog({ mode: 'profil', id: dialogPerson.id }); void reload() }}
        />
      )}
      {dialog?.mode === 'terhapus' && <TrashDialog treeId={tree.id} onClose={() => setDialog(null)} onRestored={(label, result) => void restored(label, result)} />}
    </>
  )
}
