export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

/** Menampilkan 'YYYY', 'YYYY-MM', atau 'YYYY-MM-DD'. */
export function formatDate(value: string, approx = false): string {
  const [year, month, day] = value.split('-')
  const text = [day && Number(day), month && MONTHS[Number(month) - 1], year].filter(Boolean).join(' ')
  return approx ? `sekitar ${text}` : text
}
