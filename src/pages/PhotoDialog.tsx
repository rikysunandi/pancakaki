import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { UserError, type Tree } from '../data/api'
import { openPhoto, paint, processPhoto } from '../data/olahFoto'
import { savePhoto } from '../data/photos'
import { clampCrop, startCrop, zoomCrop, type Crop } from '../domain/potong'
import type { Person } from '../domain/types'
import { useModal } from './useModal'

const PREVIEW = 640
const MAX_ZOOM = 4

interface Props {
  tree: Tree
  person: Person
  onClose: () => void
  onSaved: () => void
}

export function PhotoDialog({ tree, person, onClose, onSaved }: Props) {
  const dialog = useModal()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const chosen = useRef(0)
  const [image, setImage] = useState<ImageBitmap | null>(null)
  const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, side: 1 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (image && canvas.current) paint(canvas.current, image, crop)
  }, [image, crop])
  useEffect(() => () => image?.close(), [image])

  const choose = async (file: File | undefined) => {
    if (!file) return
    const turn = ++chosen.current
    setError(null)
    const result = await openPhoto(file)
    if (turn !== chosen.current) return
    if (typeof result === 'string') {
      setImage(null)
      setError(result)
      return
    }
    setImage(result)
    setCrop(startCrop(result.width, result.height))
  }

  const zoom = image ? Math.min(image.width, image.height) / crop.side : 1
  const move = (x: number, y: number) => image && setCrop((c) => clampCrop(image.width, image.height, { ...c, x: c.x + x * c.side, y: c.y + y * c.side }))

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return
    const { width } = e.currentTarget.getBoundingClientRect()
    move((drag.current.x - e.clientX) / width, (drag.current.y - e.clientY) / width)
    drag.current = { x: e.clientX, y: e.clientY }
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const step = ({ ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] } as Record<string, [number, number]>)[e.key]
    if (!step) return
    e.preventDefault()
    move(...step)
  }

  const close = () => {
    if (!busy && (!image || confirm('Foto belum disimpan. Tutup?'))) onClose()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !image) return
    setBusy(true)
    setError(null)
    try {
      await savePhoto(tree.id, person.id, person.photoId, await processPhoto(image, crop))
      onSaved()
    } catch (e) {
      setError(e instanceof UserError ? e.message : 'Foto gagal diolah. Coba foto lain.')
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="judul-foto" onCancel={(e) => { e.preventDefault(); close() }}>
      <form onSubmit={(e) => void submit(e)}>
        <h2 id="judul-foto">Foto {person.fullName}</h2>
        <label>
          Pilih foto (JPG, PNG, atau WebP, maksimal 10 MB)
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => void choose(e.target.files?.[0])} />
        </label>
        {image && (
          <>
            <canvas
              ref={canvas} className="potong" width={PREVIEW} height={PREVIEW} tabIndex={0} role="img"
              aria-label="Potongan foto. Geser dengan tombol panah." onKeyDown={onKeyDown} onPointerMove={onPointerMove}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY } }}
              onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
            />
            <label>
              Perbesar
              <input type="range" min={1} max={MAX_ZOOM} step={0.05} value={zoom} onChange={(e) => setCrop(zoomCrop(image.width, image.height, crop, Number(e.target.value)))} />
            </label>
            <p className="bantuan">Geser foto untuk mengatur posisi wajah.{person.photoId && ' Foto lama akan diganti dan tidak dapat dipulihkan.'}</p>
          </>
        )}
        {error && <p role="alert" className="galat">{error}</p>}
        <div className="tindakan">
          <button type="button" onClick={close}>Batal</button>
          <button type="submit" className="utama" disabled={busy || !image}>{busy ? 'Menyimpan…' : 'Simpan foto'}</button>
        </div>
      </form>
    </dialog>
  )
}
