import type { AppData } from './types'
import { supabase } from './supabase'

/**
 * Cover images and sync. An upload lands in the document as a data URL so it shows at once,
 * signed in or not. Before the document is pushed, every embedded cover is uploaded to the
 * user's folder in the `covers` bucket and replaced by its URL, so other devices get a link
 * rather than a megabyte of base64. Unsplash covers and the bundled default are URLs already.
 */

const BUCKET = 'covers'

export const isDataUrl = (s?: string): s is string => !!s && s.startsWith('data:')

function blobFromDataUrl(dataUrl: string): { blob: Blob; ext: string } {
  const comma = dataUrl.indexOf(',')
  const head = dataUrl.slice(0, comma)
  const mime = /^data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg'
  const bin = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'
  return { blob: new Blob([bytes], { type: mime }), ext }
}

/** Let the browser fetch the hosted image before the page swaps to it, so nothing flashes. */
function preload(url: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve()
    img.onerror = () => resolve()
    img.src = url
  })
}

/**
 * Upload an embedded cover for the signed-in user; resolves to its public URL. Resolves to null
 * when there is no Supabase client or no session; throws when the upload itself fails.
 */
export async function uploadCover(dataUrl: string): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  const uid = data.session?.user.id
  if (!uid) return null
  const { blob, ext } = blobFromDataUrl(dataUrl)
  const path = `${uid}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false })
  if (error) throw new Error(`Cover upload failed: ${error.message}`)
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
  await preload(url)
  return url
}

/**
 * Replace every embedded cover in a document with a hosted one. Resolves to the changed
 * document (freshly stamped), or null when there was nothing to move or no session to move it with.
 */
export async function migrateCovers(data: AppData): Promise<AppData | null> {
  let changed = false
  let settings = data.settings
  if (isDataUrl(settings.cover)) {
    const url = await uploadCover(settings.cover)
    if (!url) return null
    settings = { ...settings, cover: url }
    changed = true
  }
  const lists = []
  for (const list of data.lists) {
    if (isDataUrl(list.cover)) {
      const url = await uploadCover(list.cover)
      if (url) {
        lists.push({ ...list, cover: url })
        changed = true
        continue
      }
    }
    lists.push(list)
  }
  return changed ? { ...data, settings, lists, updatedAt: Date.now() } : null
}
