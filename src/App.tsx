import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { SignIn } from './auth/SignIn'
import { supabase } from './auth/supabase'
import { useSession } from './auth/useSession'
import { FamilyChart } from './chart/FamilyChart'
import { CARD_HEIGHT, CARD_WIDTH } from './chart/layout'
import { lifeSpan } from './chart/PersonCard'
import { useFit } from './chart/useFit'
import { useLayout } from './chart/useLayout'
import { keluargaBesar, keluargaUji } from './data/contoh'
import type { Family } from './domain/types'
import { collapseBelow, hiddenPersons } from './domain/visibility'

const SAMPLES = {
  uji: { label: 'Kasus uji', family: keluargaUji() },
  besar: { label: '500 anggota', family: keluargaBesar(500) },
}
type SampleId = keyof typeof SAMPLES
const NONE: ReadonlySet<string> = new Set()
const LARGE_FAMILY = 100
const SUMMARY_GENERATIONS = 3
const initialCollapse = (family: Family) => (family.persons.length > LARGE_FAMILY ? collapseBelow(family, SUMMARY_GENERATIONS) : NONE)
const animate = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350)

function Account({ email }: { email: string }) {
  const [failed, setFailed] = useState(false)
  // Lingkup "local" hanya mengeluarkan perangkat ini.
  const signOut = async () => setFailed(Boolean((await supabase?.auth.signOut({ scope: 'local' }))?.error))
  return (
    <div className="akun">
      <span>{failed ? 'Gagal keluar, coba lagi.' : email}</span>
      <button type="button" onClick={() => void signOut()}>Keluar</button>
    </div>
  )
}

function Prototype({ email }: { email: string }) {
  const [sample, setSample] = useState<SampleId>('uji')
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(NONE)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [centerId, setCenterId] = useState<string | null>(null)
  const flow = useReactFlow()
  const main = useRef<HTMLElement>(null)
  const fit = useFit(main)

  const { family } = SAMPLES[sample]
  const hidden = useMemo(() => hiddenPersons(family, collapsed), [family, collapsed])
  const { state, error } = useLayout(family, hidden)
  const ready = state?.family === family ? state : null
  const selected = family.persons.find((p) => p.id === selectedId)

  const toggle = useCallback((id: string) => {
    setSelectedId(id)
    setCollapsed((old) => {
      const next = new Set(old)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])

  const changeSample = (id: SampleId) => {
    setSample(id)
    setCollapsed(initialCollapse(SAMPLES[id].family))
    setSelectedId(null)
    setCenterId(null)
  }

  const center = (id: string) => {
    const at = ready?.layout.persons.get(id)
    if (!at) return
    setCenterId(id)
    void flow.setCenter(at.x + CARD_WIDTH / 2, at.y + CARD_HEIGHT / 2, { zoom: 1, duration: animate() })
  }

  return (
    <div className="aplikasi">
      <header>
        <h1>Pancakaki</h1>
        <p>Prototipe bagan. Semua nama fiktif.</p>
        <label>
          Data contoh
          <select value={sample} onChange={(e) => changeSample(e.target.value as SampleId)}>
            {Object.entries(SAMPLES).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <Account email={email} />
      </header>
      <main ref={main}>
        {ready && (
          <FamilyChart
            key={sample}
            family={family} state={ready} collapsed={collapsed} selectedId={selectedId} centerId={centerId}
            onSelect={setSelectedId} onToggle={toggle} fit={fit}
          />
        )}
        {!ready && !error && <p className="pesan" role="status">Menata bagan…</p>}
        {error && <p className="pesan" role="alert">Bagan gagal ditata. Muat ulang halaman untuk mencoba lagi.</p>}

        {selected && ready?.layout.persons.has(selected.id) && (
          <section className="rincian" aria-label="Anggota terpilih">
            <div>
              <h2>{selected.fullName}</h2>
              {!selected.isPlaceholder && <p>{lifeSpan(selected)}</p>}
            </div>
            <button type="button" onClick={() => center(selected.id)}>Jadikan pusat</button>
          </section>
        )}

        <div className="kontrol" role="group" aria-label="Kontrol tampilan">
          <button type="button" onClick={() => setCollapsed(collapsed.size ? NONE : collapseBelow(family, SUMMARY_GENERATIONS))}>
            {collapsed.size ? 'Buka semua' : 'Ringkas'}
          </button>
          <button type="button" aria-label="Perbesar" onClick={() => void flow.zoomIn({ duration: animate() / 2 })}>+</button>
          <button type="button" aria-label="Perkecil" onClick={() => void flow.zoomOut({ duration: animate() / 2 })}>−</button>
          <button type="button" onClick={() => ready && fit(ready.layout, animate())}>Paskan</button>
        </div>
      </main>
      <footer>
        <ul aria-label="Keterangan garis">
          <li><svg viewBox="0 0 36 4" aria-hidden="true"><path className="garis kandung" d="M0,2H36" /></svg>Kandung</li>
          <li><svg viewBox="0 0 36 4" aria-hidden="true"><path className="garis angkat" d="M0,2H36" /></svg>Angkat</li>
          <li><svg viewBox="0 0 36 4" aria-hidden="true"><path className="garis tiri" d="M0,2H36" /></svg>Tiri</li>
        </ul>
        {ready && <p>{ready.layout.persons.size} dari {family.persons.length} anggota tampil, ditata dalam {ready.ms} ms</p>}
      </footer>
    </div>
  )
}

export function App() {
  const session = useSession()
  if (session === undefined) return <p className="pesan" role="status">Memeriksa login…</p>
  if (session === null) return <SignIn />
  return (
    <ReactFlowProvider>
      <Prototype email={session.user.email ?? 'Akun Google'} />
    </ReactFlowProvider>
  )
}
