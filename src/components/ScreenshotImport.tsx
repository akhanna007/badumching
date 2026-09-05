import { useRef, useState } from 'react'
import { useStore } from '../store'
import { importScreenshotMeetings } from '../screenshot'

/** "Import screenshot" → pick a calendar image → meetings become to-dos.
 *  First use asks for an Anthropic API key (stored locally). */
export function ScreenshotImport() {
  const anthropicKey = useStore((s) => s.data.settings.anthropicKey)
  const setAnthropicKey = useStore((s) => s.setAnthropicKey)
  const status = useStore((s) => s.calendarStatus)
  const [askKey, setAskKey] = useState(false)
  const [draft, setDraft] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const busy = status === 'reading screenshot…'

  return (
    <>
      <button
        className="ghost-btn"
        disabled={busy}
        onClick={() => (anthropicKey ? fileRef.current?.click() : setAskKey(true))}
      >
        {busy ? 'Reading…' : 'Import screenshot'}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void importScreenshotMeetings(file)
          e.target.value = ''
        }}
      />
      {askKey && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setAskKey(false)}>
          <div className="modal">
            <h2>Import from a screenshot</h2>
            <p className="modal-sub">
              Drop in a screenshot of your calendar and Claude reads the meetings into their
              weekdays. It needs your own Anthropic API key — stored only on this device, and the
              screenshot goes only to the Anthropic API. Each import costs a few cents.
            </p>
            <div className="field">
              <label>Anthropic API key</label>
              <input
                className="text-field"
                type="password"
                placeholder="sk-ant-…"
                value={draft}
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
              />
              <p className="field-help">
                Create one at console.anthropic.com → API keys. You can clear it any time by saving
                an empty key here.
              </p>
            </div>
            <div className="modal-actions">
              <button className="ghost-btn" onClick={() => setAskKey(false)}>
                Cancel
              </button>
              <button
                className="primary-btn"
                disabled={!draft.trim() && !anthropicKey}
                onClick={() => {
                  setAnthropicKey(draft.trim() || undefined)
                  setAskKey(false)
                  setDraft('')
                  if (draft.trim()) fileRef.current?.click()
                }}
              >
                Save &amp; choose screenshot
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
