import type { Crop } from '../domain/potong'

const LARGE = 800
const SMALL = 160
/** Sama dengan batas ukuran bucket di server. */
const MAX_BYTES = 307_200
const MAX_SOURCE_MB = 10

/** Mengembalikan gambar, atau pesan yang menjelaskan mengapa berkas ditolak. */
export async function openPhoto(file: File): Promise<ImageBitmap | string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Jenis berkas ini tidak didukung. Pilih foto JPG, PNG, atau WebP.'
  if (file.size > MAX_SOURCE_MB * 1024 * 1024) return `Ukuran foto ini ${Math.ceil(file.size / 1024 / 1024)} MB. Batasnya ${MAX_SOURCE_MB} MB.`
  try {
    return await createImageBitmap(file)
  } catch {
    return 'Foto tidak dapat dibaca. Berkasnya mungkin rusak.'
  }
}

function draw(source: CanvasImageSource, crop: Crop, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  paint(canvas, source, crop)
  return canvas
}

export function paint(canvas: HTMLCanvasElement, source: CanvasImageSource, { x, y, side }: Crop) {
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  // JPEG tidak mengenal transparansi; tanpa ini latarnya menjadi hitam.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(source, x, y, side, side, 0, 0, canvas.width, canvas.height)
}

async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob && blob.size <= MAX_BYTES) return blob
  }
  throw new Error('foto tidak dapat diperkecil')
}

/** Menggambar ulang foto ke kanvas juga membuang metadata, termasuk lokasi. */
export async function processPhoto(source: ImageBitmap, crop: Crop): Promise<{ large: Blob; small: Blob }> {
  const size = Math.max(SMALL, Math.min(LARGE, Math.round(crop.side)))
  const large = draw(source, crop, size)
  const small = draw(large, { x: 0, y: 0, side: size }, SMALL)
  return { large: await encode(large), small: await encode(small) }
}
