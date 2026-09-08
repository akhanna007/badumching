import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import type { CoverCredit } from '../types'
import { useStore } from '../store'
import { trackUnsplashUse } from '../unsplash'
import { UnsplashPicker } from './UnsplashPicker'
import { useDismiss } from './dismiss'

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

export interface CoverHandle {
  upload(): void
  unsplash(): void
  reposition(): void
  remove(): void
}

/** Page cover: accent gradient placeholder, upload, Unsplash, reposition-by-drag, remove. The
 *  actions live in a ⋯ menu that appears on hover, and a view can drive them through the ref. */
export const Cover = forwardRef<CoverHandle, Props>(function Cover(
  { cover, pos: savedPos, credit, searchHint, onCover, onPos, onHide },
  ref,
) {
  const unsplashKey = useStore((s) => s.data.settings.unsplashKey)
  const fileRef = useRef<HTMLInputElement>(null)
  const [unsplashOpen, setUnsplashOpen] = useState(false)
  // Non-null while in reposition mode; committed on Save, discarded on Cancel.
  const [draftPos, setDraftPos] = useState<number | null>(null)
  const drag = useRef<{ startY: number; startPos: number; height: number } | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useDismiss(menuRef, menuOpen, () => setMenuOpen(false))
  const pick = (fn: () => void) => () => {
    setMenuOpen(false)
    fn()
  }
  useImperativeHandle(
    ref,
    () => ({
      upload: () => fileRef.current?.click(),
      unsplash: () => setUnsplashOpen(true),
      reposition: () => setDraftPos(savedPos),
      remove: () => onCover(undefined),
    }),
    [savedPos, onCover],
  )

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
      <div className={'cover-actions' + (menuOpen ? ' open' : '')} onPointerDown={(e) => e.stopPropagation()}>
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
          <div className="more-wrap" ref={menuRef}>
            <button
              className={'cover-more' + (menuOpen ? ' open' : '')}
              aria-label="Cover options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
                <circle cx="3" cy="8" r="1.4" />
                <circle cx="8" cy="8" r="1.4" />
                <circle cx="13" cy="8" r="1.4" />
              </svg>
            </button>
            {menuOpen && (
              <div className="head-menu cover-menu" role="menu">
                <button role="menuitem" onClick={pick(() => fileRef.current?.click())}>
                  {cover ? 'Change cover' : 'Upload a cover'}
                </button>
                <button role="menuitem" onClick={pick(() => setUnsplashOpen(true))}>
                  Pick from Unsplash
                </button>
                {cover && (
                  <button role="menuitem" onClick={pick(() => setDraftPos(savedPos))}>
                    Reposition
                  </button>
                )}
                {cover && (
                  <button role="menuitem" onClick={pick(() => onCover(undefined))}>
                    Remove
                  </button>
                )}
                <button role="menuitem" onClick={pick(onHide)}>
                  Hide cover
                </button>
              </div>
            )}
          </div>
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
})
