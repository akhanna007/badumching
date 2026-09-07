/** Pictures that come in from a file picker, a paste or a drop. */

const MAX_EDGE = 1400
/** Files this small go in as they are; anything bigger is redrawn at a sensible size. */
const KEEP_BYTES = 250_000

export const imageFiles = (dt: DataTransfer | null): File[] =>
  dt ? [...dt.files].filter((f) => f.type.startsWith('image/')) : []

const readAsDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

/** A picture ready to keep in the document: shrunk to fit, unless it is already small. */
export async function fileToDataUrl(file: File): Promise<string> {
  if (file.size <= KEEP_BYTES || file.type === 'image/svg+xml' || file.type === 'image/gif') return readAsDataUrl(file)
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    // A PNG stays a PNG only when it needs its transparency; a screenshot is far smaller as a JPEG.
    const png = file.type === 'image/png' && hasTransparency(ctx, canvas.width, canvas.height)
    return canvas.toDataURL(png ? 'image/png' : 'image/jpeg', 0.84)
  } catch {
    return readAsDataUrl(file)
  }
}

/** True when any sampled pixel is see-through. */
function hasTransparency(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const { data } = ctx.getImageData(0, 0, w, h)
  const step = Math.max(1, Math.floor(data.length / 4 / 20_000)) * 4
  for (let i = 3; i < data.length; i += step) if (data[i] < 255) return true
  return false
}
