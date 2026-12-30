/** Bagian persegi dari gambar asli, dalam piksel gambar itu. */
export interface Crop {
  x: number
  y: number
  side: number
}

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max)

export const clampCrop = (width: number, height: number, { x, y, side }: Crop): Crop => ({ x: clamp(x, width - side), y: clamp(y, height - side), side })

export function startCrop(width: number, height: number): Crop {
  const side = Math.min(width, height)
  return { x: (width - side) / 2, y: (height - side) / 2, side }
}

/** Mengubah perbesaran dengan titik tengah yang tetap. */
export function zoomCrop(width: number, height: number, crop: Crop, zoom: number): Crop {
  const side = Math.min(width, height) / zoom
  const shift = (crop.side - side) / 2
  return clampCrop(width, height, { x: crop.x + shift, y: crop.y + shift, side })
}
