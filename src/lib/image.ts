/** Scale (w, h) down so the longer side is at most `max`. Never scales up. */
export function fitWithin(w: number, h: number, max: number) {
  const s = Math.min(1, max / Math.max(w, h))
  return { width: Math.round(w * s), height: Math.round(h * s) }
}

/** Decoded byte size of a base64 data URL. */
export const dataUrlBytes = (url: string) => {
  const b64 = url.slice(url.indexOf(',') + 1)
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0)
}

export const MAX_PHOTO_BYTES = 150_000

/**
 * Shrinks a photo to a JPEG data URL under `maxBytes`, stepping size and quality down.
 * Photos are stored in Firestore (no Cloud Storage on the free plan), so they must stay small.
 */
export async function compressImage(file: File, maxBytes = MAX_PHOTO_BYTES) {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.')
  const bmp = await createImageBitmap(file) // applies EXIF orientation in current browsers
  try {
    for (const [max, quality] of [
      [1280, 0.8],
      [1024, 0.75],
      [800, 0.7],
      [640, 0.6],
    ]) {
      const { width, height } = fitWithin(bmp.width, bmp.height, max)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(bmp, 0, 0, width, height)
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      if (dataUrlBytes(dataUrl) <= maxBytes) return { dataUrl, width, height }
    }
  } finally {
    bmp.close()
  }
  throw new Error('This photo could not be made small enough. Try a different one.')
}
