import { useState } from 'react'
import { supabase } from './supabase'

export function Account({ email }: { email: string }) {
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
