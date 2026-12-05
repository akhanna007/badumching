import { useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { CoverCredit } from '../types'
import { useStore } from '../store'
import { trackUnsplashUse } from '../unsplash'
import { UnsplashPicker } from './UnsplashPicker'
import { useDismiss } from './dismiss'
import { COVER, optimizeImage } from '../images'
import { GOALS_COVER } from '../goalsBanner'
import { GoalsBanner } from './GoalsBanner'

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
  /** Offer the goals banner (the week's cover only). */
  goalsOption?: boolean
}

export interface CoverHandle {
  upload(): void
  unsplash(): void
  reposition(): void
  remove(): void
}

/** Page cover: accent gradient placeholder, upload, Unsplash, reposition-by-drag, remove. The
 *  actions live in a ⋯ menu that appears on hover, and a view can drive them through the ref. */
export function Cover({ cover, pos: savedPos, credit, searchHint, onCover, onPos, onHide, goalsOption, ref }: Props & { ref?: Ref<CoverHandle> }) {
  // The goals banner is drawn, not a photo: no background image, no crop, no credit.
  const drawn = cover === GOALS_COVER
  const photo = cover && !drawn ? cover : undefined
  const unsplashKey = useStore((s) => s.data.settings.unsplashKey)
  const fileRef = useRef<HTMLInputElement>(null)
  const [unsplashOpen, setUnsplashOpen] = useState(false)
  // Non-null while in reposition mode; committed on Save, discarded on Cancel.
  const [draftPos, setDraftPos] = useState<number | null>(null)
  const drag = useRef<{ startY: number; startPos: number; height: number } | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  /** A new cover is being prepared: a sheen sweeps the banner until it lands. */
  const [busy, setBusy] = useState(false)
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
        'cover' + (cover ? '' : ' placeholder') + (drawn ? ' goals-cover' : '') + (repositioning ? ' repositioning' : '') + (busy ? ' busy' : '')
      }
      style={photo ? { backgroundImage: `url(${photo})`, backgroundPositionY: `${pos}%` } : undefined}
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
      {drawn && <GoalsBanner />}
      {repositioning && <span className="cover-hint">Drag to reposition</span>}
      {photo && credit && !repositioning && (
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
                <button role="menuitem" onClick={() => pick(() => fileRef.current?.click())()}>
                  {cover ? 'Change cover' : 'Upload a cover'}
                </button>
                <button role="menuitem" onClick={pick(() => setUnsplashOpen(true))}>
                  Pick from Unsplash
                </button>
                {goalsOption && !drawn && (
                  <button role="menuitem" onClick={pick(() => onCover(GOALS_COVER))}>
                    Goals banner
                  </button>
                )}
                {photo && (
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
          if (file) {
            setBusy(true)
            void optimizeImage(file, COVER)
              .then((url) => onCover(url))
              .finally(() => setBusy(false))
          }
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
