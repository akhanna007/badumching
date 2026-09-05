import { useRef, useState } from 'react'
import type { CoverCredit } from '../types'
import { useStore } from '../store'
import { trackUnsplashUse } from '../unsplash'
import { UnsplashPicker } from './UnsplashPicker'

const MAX_WIDTH = 1920

/** Downscale + re-encode so the cover fits comfortably in localStorage. */
function toDataUrl(file: File, cb: (url: string) => void) {
  const img = new Image()
  const objectUrl = URL.createObjectURL(file)
  img.onload = () => {
    const scale = Math.min(1, MAX_WIDTH / img.width)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    cb(canvas.toDataURL('image/jpeg', 0.85))
    URL.revokeObjectURL(objectUrl)
  }
  img.src = objectUrl
}

interface Props {
  cover?: string
  /** Vertical crop, 0–100; only meaningful with a cover image. */
  pos: number
  credit?: CoverCredit
  /** Seed for the Unsplash search, e.g. the page name. */
  searchHint?: string
  onCover(cover?: string, credit?: CoverCredit): void
  onPos(pos: number): void
  /** Hide the banner entirely; the view offers an "Add cover" button to undo. */
  onHide(): void
}

/** Page cover: accent gradient placeholder, upload, Unsplash, reposition-by-drag, remove. */
export function Cover({ cover, pos: savedPos, credit, searchHint, onCover, onPos, onHide }: Props) {
  const unsplashKey = useStore((s) => s.data.settings.unsplashKey)
  const fileRef = useRef<HTMLInputElement>(null)
  const [unsplashOpen, setUnsplashOpen] = useState(false)
  // Non-null while in reposition mode; committed on Save, discarded on Cancel.
  const [draftPos, setDraftPos] = useState<number | null>(null)
  const drag = useRef<{ startY: number; startPos: number; height: number } | null>(null)

  const repositioning = draftPos !== null
  const pos = draftPos ?? savedPos

  return (
    <div
      className={
        'cover' + (cover ? '' : ' placeholder') + (repositioning ? ' repositioning' : '')
      }
      style={cover ? { backgroundImage: `url(${cover})`, backgroundPositionY: `${pos}%` } : undefined}
      onPointerDown={(e) => {
        if (!repositioning) return
        drag.current = { startY: e.clientY, startPos: pos, height: e.currentTarget.clientHeight }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!repositioning || !drag.current) return
        const dy = e.clientY - drag.current.startY
        const next = drag.current.startPos - (dy / drag.current.height) * 100
        setDraftPos(Math.max(0, Math.min(100, next)))
      }}
      onPointerUp={() => {
        drag.current = null
      }}
    >
      {repositioning && <span className="cover-hint">Drag to reposition</span>}
      {cover && credit && !repositioning && (
        <a
          className="cover-credit"
          href={credit.url}
          target="_blank"
          rel="noreferrer"
          onPointerDown={(e) => e.stopPropagation()}
        >
          Photo: {credit.name} / Unsplash
        </a>
      )}
      {/* Keep button presses out of the drag handler — capturing the pointer
          on the cover would swallow the buttons' click events. */}
      <div className="cover-actions" onPointerDown={(e) => e.stopPropagation()}>
        {repositioning ? (
          <>
            <button
              onClick={() => {
                onPos(pos)
                setDraftPos(null)
              }}
            >
              Save position
            </button>
            <button onClick={() => setDraftPos(null)}>Cancel</button>
          </>
        ) : (
          <>
            <button onClick={() => fileRef.current?.click()}>
              {cover ? 'Change cover' : 'Upload'}
            </button>
            <button onClick={() => setUnsplashOpen(true)}>Unsplash</button>
            {cover && <button onClick={() => setDraftPos(savedPos)}>Reposition</button>}
            {cover && <button onClick={() => onCover(undefined)}>Remove</button>}
            <button onClick={onHide}>Hide cover</button>
          </>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) toDataUrl(file, (url) => onCover(url))
          e.target.value = ''
        }}
      />
      {unsplashOpen && (
        <UnsplashPicker
          initialQuery={searchHint}
          onClose={() => setUnsplashOpen(false)}
          onPick={(photo) => {
            if (unsplashKey) trackUnsplashUse(unsplashKey, photo)
            onCover(photo.regular, photo.credit)
            setUnsplashOpen(false)
          }}
        />
      )}
    </div>
  )
}
