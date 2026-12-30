import { useEffect, useState, type FormEvent } from 'react'
import { Account } from '../auth/Account'
import { createTree, listTrees, UserError, type TreeSummary } from '../data/api'
import { treeHref } from '../router'

const ROLE = { owner: 'Pemilik', editor: 'Editor', viewer: 'Pembaca' }
const messageOf = (error: unknown) => (error instanceof UserError ? error.message : 'Terjadi kesalahan. Coba lagi.')

export function TreeList({ email }: { email: string }) {
  const [trees, setTrees] = useState<TreeSummary[] | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    listTrees().then((list) => current && setTrees(list), (e: unknown) => current && setLoadError(messageOf(e)))
    return () => {
      current = false
    }
  }, [attempt])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      location.hash = treeHref(await createTree(name))
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }

  return (
    <div className="aplikasi">
      <header>
        <h1>Pancakaki</h1>
        <Account email={email} />
      </header>
      <main className="gulir">
        <div className="daftar">
          <h2>Pohon keluarga Anda</h2>
          {loadError && (
            <p role="alert">
              {loadError}{' '}
              <button type="button" onClick={() => { setLoadError(null); setAttempt(attempt + 1) }}>Coba lagi</button>
            </p>
          )}
          {!trees && !loadError && <p role="status">Memuat pohon…</p>}
          {trees?.length === 0 && <p>Belum ada pohon. Beri nama keluarga Anda di bawah untuk memulai.</p>}
          {trees && trees.length > 0 && (
            <ul className="pohon">
              {trees.map((tree) => (
                <li key={tree.id}>
                  <a href={treeHref(tree.id)}>
                    <strong>{tree.name}</strong>
                    <span>{tree.personCount} anggota, {ROLE[tree.role]}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {trees && (
            <form onSubmit={(e) => void submit(e)}>
              <label>
                Nama pohon baru
                <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="Nama keluarga" autoComplete="off" />
              </label>
              <button type="submit" className="utama" disabled={busy}>{busy ? 'Membuat…' : 'Buat pohon'}</button>
              {error && <p role="alert">{error}</p>}
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
