import { useEffect, useState } from 'react'
import { dismissHandoff, handoffCode, releaseSession, useSync } from '../sync'

/**
 * Shown in a phone's browser tab that a sign-in link just signed in. The Home Screen app keeps its
 * own storage, so the sign-in cannot reach it by itself: one tap copies a code, pasting it under
 * Sign in inside the app signs the app in, and this tab lets go of the session so the two never
 * fight over it.
 */
export function HandoffSheet() {
  const handoff = useSync((s) => s.handoff)
  const [code, setCode] = useState<string | null>(null)
  const [stage, setStage] = useState<'ready' | 'copied' | 'manual'>('ready')

  // The code is fetched ahead of the tap: Safari only lets the clipboard be written during the tap itself.
  const [shown, setShown] = useState(handoff)
  if (handoff !== shown) {
    setShown(handoff)
    if (handoff) setStage('ready')
  }
  useEffect(() => {
    if (!handoff) return
    void handoffCode().then(setCode)
  }, [handoff])

  if (!handoff) return null

  const copy = async () => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
    } catch {
      setStage('manual')
      return
    }
    setStage('copied')
    await releaseSession()
  }

  return (
    <div className="handoff" role="dialog" aria-label="Hand the sign-in to the app">
      <h2 className="handoff-title">Signed in here, in the browser</h2>
      {stage === 'ready' && (
        <>
          <p className="handoff-text">
            If you use badumching from your Home Screen, hand this sign-in to it: copy the code, open the app, tap{' '}
            <strong>Sign in</strong> and paste it there.
          </p>
          <div className="handoff-actions">
            <button className="ghost-btn" onClick={dismissHandoff}>
              Stay in the browser
            </button>
            <button className="primary-btn" disabled={!code} onClick={() => void copy()}>
              Copy sign-in code
            </button>
          </div>
        </>
      )}
      {stage === 'copied' && (
        <>
          <p className="handoff-text">
            Copied. Open the app from your Home Screen, tap <strong>Sign in</strong>, and paste. This tab has let go of
            the sign-in so the app can keep it.
          </p>
          <div className="handoff-actions">
            <button className="ghost-btn" onClick={dismissHandoff}>
              Done
            </button>
          </div>
        </>
      )}
      {stage === 'manual' && (
        <>
          <p className="handoff-text">
            Copying was blocked here. Select the code, copy it yourself, then paste it under <strong>Sign in</strong> in
            the app.
          </p>
          <input className="text-field handoff-code" readOnly value={code ?? ''} onFocus={(e) => e.currentTarget.select()} />
          <div className="handoff-actions">
            <button className="ghost-btn" onClick={dismissHandoff}>
              Stay in the browser
            </button>
            <button
              className="primary-btn"
              onClick={() => {
                void releaseSession()
                dismissHandoff()
              }}
            >
              I’ve copied it
            </button>
          </div>
        </>
      )}
    </div>
  )
}
