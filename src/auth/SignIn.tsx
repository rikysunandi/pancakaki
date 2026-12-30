import { useEffect, useState } from 'react'
import { redirectError } from './redirectError'
import { supabase } from './supabase'

export function SignIn() {
  const [message, setMessage] = useState(() => redirectError(location.href))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (redirectError(location.href)) history.replaceState(null, '', import.meta.env.BASE_URL)
    // Tombol aktif lagi bila pengguna menekan "kembali" dari halaman Google.
    const reset = (event: PageTransitionEvent) => event.persisted && setBusy(false)
    addEventListener('pageshow', reset)
    return () => removeEventListener('pageshow', reset)
  }, [])

  const signIn = async () => {
    if (!supabase) return
    setBusy(true)
    setMessage(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: new URL(import.meta.env.BASE_URL, location.origin).href },
    })
    if (error) {
      console.error(error)
      setBusy(false)
      setMessage('Halaman login Google tidak dapat dibuka. Periksa koneksi Anda, lalu coba lagi.')
    }
  }

  return (
    <main className="masuk">
      <h1>Pancakaki</h1>
      <p>Pohon keluarga yang disusun bersama. Masuk untuk melihatnya.</p>
      {supabase
        ? <button type="button" className="utama" disabled={busy} onClick={() => void signIn()}>{busy ? 'Membuka Google…' : 'Masuk dengan Google'}</button>
        : <p role="alert">Koneksi ke server belum diatur. Isi <code>.env.local</code> sesuai panduan, lalu jalankan ulang aplikasi.</p>}
      {message && <p role="alert">{message}</p>}
    </main>
  )
}
