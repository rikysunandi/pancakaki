import { useMemo, useState, type FormEvent } from 'react'
import { lifeSpan } from '../chart/PersonCard'
import { addPerson, getSensitive, updatePerson, UserError, type NewPerson, type PersonInput, type Relation, type Tree } from '../data/api'
import { parentsOf, partnersOf, similarNames } from '../domain/kerabat'
import { LIFE_STATUSES, PARENT_TYPES, UNION_STATUSES } from '../domain/label'
import type { LifeStatus, ParentType, Person, UnionStatus } from '../domain/types'
import { DateField } from './DateField'
import { useModal } from './useModal'

export type DialogTarget = { mode: 'tambah'; anchor: Person | null } | { mode: 'ubah'; person: Person & { version: number } }

interface Props {
  tree: Tree
  target: DialogTarget
  onClose: () => void
  onSaved: (personId: string) => void
}

const RELATIONS: [Relation, string][] = [['orang-tua', 'Orang tua'], ['pasangan', 'Pasangan'], ['anak', 'Anak'], ['saudara', 'Saudara']]

const TEXTS = ['nickname', 'birthPlace', 'occupation', 'deathPlace', 'burialPlace'] as const
const PRIVATE_TEXTS = ['phone', 'email', 'address', 'city', 'notes'] as const
type Texts = Record<(typeof TEXTS)[number] | (typeof PRIVATE_TEXTS)[number], string>

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)
const describe = (p: Person) => (p.birthYear ? `${p.fullName} (${lifeSpan(p)})` : p.fullName)

export function PersonDialog({ tree, target, onClose, onSaved }: Props) {
  const dialog = useModal()
  const editing = target.mode === 'ubah' ? target.person : null
  const anchor = target.mode === 'tambah' ? target.anchor : null
  const partners = useMemo(() => (anchor ? partnersOf(tree, anchor.id) : []), [tree, anchor])

  const [relation, setRelation] = useState<Relation>('anak')
  const [existing, setExisting] = useState(false)
  const [existingId, setExistingId] = useState('')
  const [name, setName] = useState(editing && !editing.isPlaceholder ? editing.fullName : '')
  const [gender, setGender] = useState<string>(editing?.gender ?? '')
  const [life, setLife] = useState<LifeStatus>(editing?.lifeStatus ?? 'hidup')
  const [birth, setBirth] = useState('')
  const [birthApprox, setBirthApprox] = useState(editing?.birthApprox ?? false)
  const [death, setDeath] = useState(editing?.deathDate ?? '')
  const [deathApprox, setDeathApprox] = useState(editing?.deathApprox ?? false)
  const [neverMarried, setNeverMarried] = useState(editing?.neverMarried ?? false)
  const [texts, setTexts] = useState<Texts>(() => ({
    nickname: editing?.nickname ?? '', birthPlace: editing?.birthPlace ?? '', occupation: editing?.occupation ?? '',
    deathPlace: editing?.deathPlace ?? '', burialPlace: editing?.burialPlace ?? '', phone: '', email: '', address: '', city: '', notes: '',
  }))
  // Saat mengubah, data pribadi baru dimuat bila diminta. Selama tertutup, isinya tidak ikut dikirim.
  const [privateOpen, setPrivateOpen] = useState(!editing || Boolean(editing.isPlaceholder))
  const [opening, setOpening] = useState(false)
  const [otherParent, setOtherParent] = useState(partners.length === 1 ? partners[0]!.id : partners.length ? 'pilih' : '')
  const [parentType, setParentType] = useState<ParentType>('kandung')
  const [unionStatus, setUnionStatus] = useState<UnionStatus>('menikah')
  const [changed, setChanged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const openPrivate = async () => {
    if (!editing || opening) return
    setOpening(true)
    setError(null)
    try {
      const { birthDate, ...rest } = await getSensitive(editing.id, true)
      setBirth(birthDate ?? '')
      setTexts((old) => ({ ...old, ...Object.fromEntries(PRIVATE_TEXTS.map((key) => [key, rest[key] ?? ''])) }))
      setPrivateOpen(true)
    } catch (e) {
      setError(e instanceof UserError ? e.message : 'Terjadi kesalahan. Coba lagi.')
    }
    setOpening(false)
  }

  const text = (key: keyof Texts, label: string, maxLength: number, extra: { inputMode?: 'tel' | 'email' } = {}) => (
    <label>
      {label}
      <input value={texts[key]} onChange={(e) => setTexts({ ...texts, [key]: e.target.value })} maxLength={maxLength} autoComplete="off" {...extra} />
    </label>
  )

  const close = () => {
    if (busy) return
    if (!changed || confirm('Perubahan belum disimpan. Tutup formulir?')) onClose()
  }

  const others = tree.persons.filter((p) => p.id !== anchor?.id && !p.isPlaceholder)
  const similar = editing || existing ? [] : similarNames(tree, name)
  const usesParentType = anchor && (relation === 'anak' || relation === 'orang-tua')

  // Hanya peringatan: datanya janggal tetapi tetap mungkin terjadi.
  const parentAge = (() => {
    const born = existing ? others.find((p) => p.id === existingId)?.birthYear : Number(birth.slice(0, 4)) || undefined
    if (!anchor || !born) return null
    if (relation === 'orang-tua') return anchor.birthYear ? anchor.birthYear - born : null
    if (relation !== 'anak') return null
    const parents = [anchor, ...partners.filter((p) => p.id === otherParent)].flatMap((p) => p.birthYear ?? [])
    return parents.length ? born - Math.max(...parents) : null
  })()

  const canBeUnmarried = editing ? partnersOf(tree, editing.id).length === 0 : !(anchor && (relation === 'pasangan' || relation === 'orang-tua'))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    const person: PersonInput = {
      fullName: name,
      gender: gender === 'L' || gender === 'P' ? gender : null,
      lifeStatus: life,
      deathDate: death || null,
      deathApprox,
      neverMarried: canBeUnmarried && neverMarried,
      ...Object.fromEntries(TEXTS.map((key) => [key, texts[key] || null])),
      ...(privateOpen ? { birthDate: birth || null, birthApprox, ...Object.fromEntries(PRIVATE_TEXTS.map((key) => [key, texts[key] || null])) } : {}),
    }
    try {
      if (editing) {
        await updatePerson(editing.id, editing.version, person)
        onSaved(editing.id)
        return
      }
      const input: NewPerson = {
        ...(existing ? { existingId } : { person }),
        ...(anchor ? { anchorId: anchor.id, relation } : {}),
        ...(usesParentType ? { parentType } : {}),
        ...(relation === 'anak' && otherParent ? { otherParentId: otherParent } : {}),
        ...(relation === 'pasangan' ? { unionStatus } : {}),
      }
      onSaved(await addPerson(tree.id, input))
    } catch (e) {
      setError(e instanceof UserError ? e.message : 'Terjadi kesalahan. Coba lagi.')
      setBusy(false)
    }
  }

  const title = editing ? `Ubah ${editing.fullName}` : anchor ? `Tambah keluarga ${anchor.fullName}` : tree.persons.length ? 'Tambah anggota' : 'Tambah anggota pertama'

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="judul-dialog" onCancel={(e) => { e.preventDefault(); close() }}>
      <form onSubmit={(e) => void submit(e)} onChange={() => setChanged(true)}>
        <h2 id="judul-dialog">{title}</h2>

        {anchor && (
          <fieldset>
            <legend>Hubungan dengan {anchor.fullName}</legend>
            <div className="pilihan">
              {RELATIONS.map(([value, label]) => (
                <label key={value}>
                  <input type="radio" name="hubungan" checked={relation === value} onChange={() => setRelation(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {anchor && relation === 'saudara' && parentsOf(tree, anchor.id).length === 0 && (
          <p className="catatan">Orang tua mereka akan dicatat sebagai "Belum diketahui" dan bisa dilengkapi nanti.</p>
        )}

        {anchor && others.length > 0 && (
          <label className="centang">
            <input type="checkbox" checked={existing} onChange={(e) => setExisting(e.target.checked)} />
            Orangnya sudah ada di pohon ini
          </label>
        )}

        {existing ? (
          <label>
            Anggota
            <select value={existingId} onChange={(e) => setExistingId(e.target.value)} required>
              <option value="" disabled>Pilih anggota</option>
              {[...others].sort((a, b) => a.fullName.localeCompare(b.fullName, 'id')).map((p) => <option key={p.id} value={p.id}>{describe(p)}</option>)}
            </select>
          </label>
        ) : (
          <>
            <label>
              Nama lengkap
              <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="off" autoFocus />
            </label>
            {similar.length > 0 && (
              <div className="catatan" role="status">
                Nama serupa sudah ada: {similar.map(describe).join(', ')}.
                {anchor && ' Bila orangnya sama, centang "Orangnya sudah ada di pohon ini".'}
              </div>
            )}
            <div className="baris">
              <label>
                Jenis kelamin
                <select value={gender} onChange={(e) => setGender(e.target.value)}>
                  <option value="">Belum diisi</option>
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </label>
              <label>
                Status
                <select value={life} onChange={(e) => setLife(e.target.value as LifeStatus)}>{options(LIFE_STATUSES)}</select>
              </label>
            </div>
            {privateOpen ? (
              <DateField label="Tanggal lahir" value={birth} approx={birthApprox} onChange={setBirth} onApprox={setBirthApprox} />
            ) : (
              <div className="tertutup">
                <p>Tanggal lahir, kontak, alamat, dan catatan disamarkan. Bila tidak dibuka, isinya tidak berubah.</p>
                <button type="button" disabled={opening} onClick={() => void openPrivate()}>{opening ? 'Membuka…' : 'Tampilkan untuk diubah'}</button>
              </div>
            )}
            {life === 'wafat' && <DateField label="Tanggal wafat" value={death} approx={deathApprox} onChange={setDeath} onApprox={setDeathApprox} />}
            {canBeUnmarried && (
              <label className="centang">
                <input type="checkbox" checked={neverMarried} onChange={(e) => setNeverMarried(e.target.checked)} />
                Belum menikah
              </label>
            )}
            <details open={Boolean(editing)}>
              <summary>Isian lain (tidak wajib)</summary>
              <div className="isian">
                {text('nickname', 'Nama panggilan', 60)}
                {text('birthPlace', 'Tempat lahir', 120)}
                {life === 'wafat' && text('deathPlace', 'Tempat wafat', 120)}
                {life === 'wafat' && text('burialPlace', 'Tempat pemakaman', 160)}
                {text('occupation', 'Pekerjaan', 120)}
                {privateOpen && (
                  <>
                    {text('phone', 'Nomor telepon', 30, { inputMode: 'tel' })}
                    {text('email', 'Email', 254, { inputMode: 'email' })}
                    {text('address', 'Alamat', 300)}
                    {text('city', 'Kota/kabupaten', 120)}
                    <label>
                      Catatan
                      <textarea value={texts.notes} onChange={(e) => setTexts({ ...texts, notes: e.target.value })} maxLength={2000} rows={3} aria-describedby="imbauan" />
                    </label>
                    <p id="imbauan" className="bantuan">Jangan mencatat NIK, nomor KK, atau nomor rekening. Telepon, email, alamat, dan catatan disamarkan bagi pembaca.</p>
                  </>
                )}
              </div>
            </details>
          </>
        )}

        {anchor && relation === 'anak' && (
          <label>
            Orang tua lainnya
            <select value={otherParent} onChange={(e) => setOtherParent(e.target.value)} ref={(el) => el?.setCustomValidity(otherParent === 'pilih' ? 'Pilih orang tua lainnya.' : '')}>
              {partners.length > 1 && <option value="pilih" disabled>Pilih salah satu</option>}
              {partners.map((p) => <option key={p.id} value={p.id}>{describe(p)}</option>)}
              <option value="">Tidak diketahui</option>
            </select>
          </label>
        )}
        {usesParentType && (
          <label>
            {relation === 'anak' ? 'Status anak' : `Status ${anchor.fullName} sebagai anak`}
            <select value={parentType} onChange={(e) => setParentType(e.target.value as ParentType)}>{options(PARENT_TYPES)}</select>
          </label>
        )}
        {anchor && relation === 'pasangan' && (
          <label>
            Status pernikahan
            <select value={unionStatus} onChange={(e) => setUnionStatus(e.target.value as UnionStatus)}>{options(UNION_STATUSES)}</select>
          </label>
        )}

        {parentType === 'kandung' && parentAge !== null && parentAge < 12 && (
          <p className="catatan" role="status">Periksa lagi tahun lahirnya: selisih usia orang tua dan anak {parentAge < 0 ? 'terbalik' : `hanya ${parentAge} tahun`}. Anda tetap bisa menyimpannya.</p>
        )}
        {error && <p role="alert" className="galat">{error}</p>}
        <div className="tindakan">
          <button type="button" onClick={close}>Batal</button>
          <button type="submit" className="utama" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      </form>
    </dialog>
  )
}
