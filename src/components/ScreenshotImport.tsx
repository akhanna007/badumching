import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import { useStore } from '../store'
import { importScreenshotMeetings } from '../screenshot'

export interface ScreenshotHandle {
  /** Pick a calendar image; the first time asks for the API key instead. */
  start(): void
}

/** Pick a calendar screenshot → meetings become to-dos. Renders only the file input and the
 *  key dialog; the week menu's "Import a screenshot" calls `start()`. First use asks for an
 *  Anthropic API key (stored locally). */
export const ScreenshotImport = forwardRef<ScreenshotHandle>(function ScreenshotImport(_props, ref) {
  const anthropicKey = useStore((s) => s.data.settings.anthropicKey)
  const setAnthropicKey = useStore((s) => s.setAnthropicKey)
  const status = useStore((s) => s.calendarStatus)
  const [askKey, setAskKey] = useState(false)
  const [draft, setDraft] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const busy = status === 'reading screenshot…'
  useImperativeHandle(
    ref,
    () => ({
      start: () => {
        if (busy) return
        if (anthropicKey) fileRef.current?.click()
        else setAskKey(true)
      },
    }),
    [anthropicKey, busy],
  )

  return (
    <>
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
})
