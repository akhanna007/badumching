import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { searchUnsplash, type UnsplashPhoto } from '../unsplash'
import { isEnter } from '../keys'
import { Modal } from './Modal'

interface Props {
  initialQuery?: string
  onPick(photo: UnsplashPhoto): void
  onClose(): void
}

/** Search Unsplash and pick a cover. Asks for an access key on first use. */
export function UnsplashPicker({ initialQuery = '', onPick, onClose }: Props) {
  const unsplashKey = useStore((s) => s.data.settings.unsplashKey)
  const setUnsplashKey = useStore((s) => s.setUnsplashKey)
  const [keyDraft, setKeyDraft] = useState('')
  const [query, setQuery] = useState(initialQuery)
  const [photos, setPhotos] = useState<UnsplashPhoto[]>([])
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [error, setError] = useState('')

  const run = async (q: string) => {
    if (!unsplashKey || !q.trim()) return
    setState('loading')
    try {
      setPhotos(await searchUnsplash(unsplashKey, q.trim()))
      setState('idle')
    } catch (e) {
      setError((e as Error).message)
      setState('error')
    }
  }

  // Auto-search the initial query once a key exists.
  useEffect(() => {
    if (unsplashKey && initialQuery) void run(initialQuery)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsplashKey])

  return (
    <Modal label="Cover from Unsplash" onClose={onClose}>
      <div className="modal unsplash-modal">
        <h2>Cover from Unsplash</h2>
        {!unsplashKey ? (
          <>
            <p className="modal-sub">
              Search Unsplash’s photo library for covers. It needs a free access key — create an app
              at unsplash.com/developers and paste its Access Key here (stored only on this device).
            </p>
            <div className="field">
              <label>Unsplash access key</label>
              <input
                className="text-field"
                type="password"
                autoFocus
                placeholder="Access Key"
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
              />
            </div>
            <div className="modal-actions">
              <button className="ghost-btn" onClick={onClose}>
                Cancel
              </button>
              <button
                className="primary-btn"
                disabled={!keyDraft.trim()}
                onClick={() => {
                  setUnsplashKey(keyDraft.trim())
                  setKeyDraft('')
                }}
              >
                Save key
              </button>
            </div>
          </>
        ) : (
          <>
            <input
              className="text-field"
              autoFocus
              placeholder="Search photos… (e.g. mountains, gradient, ocean)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => isEnter(e) && void run(query)}
            />
            {state === 'error' && <p className="field-help us-error">{error}</p>}
            {state === 'loading' && <p className="field-help">Searching…</p>}
            {state === 'idle' && photos.length > 0 && (
              <div className="us-grid">
                {photos.map((p) => (
                  <button key={p.id} className="us-thumb" title={`Photo by ${p.credit.name}`} onClick={() => onPick(p)}>
                    <img src={p.thumb} alt={`Photo by ${p.credit.name}`} loading="lazy" />
                  </button>
                ))}
              </div>
            )}
            {state === 'idle' && photos.length === 0 && (
              <p className="field-help">Type a search and hit Enter.</p>
            )}
            <div className="modal-actions">
              <button
                className="ghost-btn danger"
                onClick={() => {
                  setUnsplashKey(undefined)
                  setPhotos([])
                }}
              >
                Forget key
              </button>
              <button className="ghost-btn" onClick={onClose}>
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
