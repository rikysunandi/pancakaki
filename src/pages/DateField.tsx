import { useState } from 'react'
import { MONTHS } from '../domain/tanggal'

interface Props {
  label: string
  value: string
  approx: boolean
  onChange: (value: string) => void
  onApprox: (approx: boolean) => void
}

const pad = (value: string) => value.padStart(2, '0')

/** Tanggal yang boleh tidak lengkap: tahun saja, bulan dan tahun, atau tanggal penuh. */
export function DateField({ label, value, approx, onChange, onApprox }: Props) {
  const [[year = '', month = '', day = ''], setParts] = useState(() => value.split('-').map((part, i) => (i ? String(Number(part)) : part)))
  const update = (y: string, m: string, d: string) => {
    setParts([y, m, d])
    onChange(y ? [y, ...(m ? [pad(m), ...(d ? [pad(d)] : [])] : [])].join('-') : '')
  }
  const name = label.toLowerCase().replace('tanggal ', '')
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="tanggal">
        <input type="number" inputMode="numeric" min={1} max={31} placeholder="Tgl" aria-label={`Hari ${name}`} value={day} onChange={(e) => update(year, month, e.target.value)} />
        <select aria-label={`Bulan ${name}`} required={Boolean(day)} value={month} onChange={(e) => update(year, e.target.value, day)}>
          <option value="">Bulan</option>
          {MONTHS.map((text, i) => <option key={text} value={i + 1}>{text}</option>)}
        </select>
        <input type="number" inputMode="numeric" min={1000} max={new Date().getFullYear()} required={Boolean(month || day)} placeholder="Tahun" aria-label={`Tahun ${name}`} value={year} onChange={(e) => update(e.target.value, month, day)} />
      </div>
      <label className="centang">
        <input type="checkbox" checked={approx} onChange={(e) => onApprox(e.target.checked)} />
        Tanggal ini perkiraan
      </label>
    </fieldset>
  )
}
