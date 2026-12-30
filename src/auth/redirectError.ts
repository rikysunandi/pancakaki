/**
 * Pesan untuk login yang gagal di Google atau Supabase. Isi `error_description`
 * tidak ditampilkan karena siapa pun dapat menulisnya lewat tautan.
 */
export function redirectError(address: string): string | null {
  const url = new URL(address)
  const params = url.searchParams.has('error') ? url.searchParams : new URLSearchParams(url.hash.slice(1))
  const error = params.get('error')
  if (!error) return null
  return error === 'access_denied'
    ? 'Login dibatalkan. Anda bisa mencobanya lagi.'
    : 'Login gagal. Coba lagi beberapa saat lagi.'
}
