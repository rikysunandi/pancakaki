import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Account } from '../auth/Account'
import { FamilyChart } from '../chart/FamilyChart'
import { CARD_HEIGHT, CARD_WIDTH } from '../chart/layout'
import { lifeSpan } from '../chart/PersonCard'
import { useFit } from '../chart/useFit'
import { useLayout } from '../chart/useLayout'
import { getTree, UserError, type Tree } from '../data/api'
import { parentsOf } from '../domain/kerabat'
import type { Family } from '../domain/types'
import { collapseBelow, hiddenPersons } from '../domain/visibility'
import { PersonDialog, type DialogTarget } from './PersonDialog'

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
      if (request === requested.current) setError(e instanceof UserError ? e.message : 'Terjadi kesalahan. Coba lagi.')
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
  const [dialog, setDialog] = useState<DialogTarget | null>(null)
  const [revealId, setRevealId] = useState<string | null>(null)
  const flow = useReactFlow()
  const main = useRef<HTMLElement>(null)
  const fit = useFit(main)

  const hidden = useMemo(() => hiddenPersons(tree, collapsed), [tree, collapsed])
  const { state, error } = useLayout(tree, hidden)
  const selected = tree.persons.find((p) => p.id === selectedId)
  const canEdit = tree.role !== 'viewer'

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

  return (
    <>
      <main ref={main}>
        {state && tree.persons.length > 0 && (
          <FamilyChart
            family={tree} state={state} collapsed={collapsed} selectedId={selectedId} centerId={centerId}
            onSelect={setSelectedId} onToggle={toggle} fit={fit}
          />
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

        {selected && state?.layout.persons.has(selected.id) && (
          <section className="rincian" aria-label="Anggota terpilih">
            <div>
              <h2>{selected.fullName}</h2>
              {!selected.isPlaceholder && <p>{lifeSpan(selected)}</p>}
            </div>
            <div className="tombol">
              {canEdit && <button type="button" className="utama" onClick={() => setDialog({ mode: 'tambah', anchor: selected })}>Tambah keluarga</button>}
              {canEdit && <button type="button" onClick={() => setDialog({ mode: 'ubah', person: selected })}>{selected.isPlaceholder ? 'Lengkapi' : 'Ubah'}</button>}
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
        {canEdit && tree.persons.length > 0 && (
          <button type="button" onClick={() => setDialog({ mode: 'tambah', anchor: null })}>Tambah tanpa hubungan</button>
        )}
      </footer>
      {dialog && <PersonDialog tree={tree} target={dialog} onClose={closeDialog} onSaved={(id) => void saved(id)} />}
    </>
  )
}
