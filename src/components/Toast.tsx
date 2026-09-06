import { useEffect } from 'react'
import { useStore } from '../store'

/** Bottom-center notice after a deletion, with a way back for anyone who does not reach for ⌘Z. */
export function Toast() {
  const notice = useStore((s) => s.notice)
  const dismiss = useStore((s) => s.dismissNotice)
  const undo = useStore((s) => s.undo)

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(dismiss, 6000)
    return () => window.clearTimeout(timer)
  }, [notice, dismiss])

  if (!notice) return null

  return (
    <div className="toast" role="status" key={notice.id}>
      <span className="toast-text">{notice.text}</span>
      <button className="toast-undo" onClick={() => undo()}>
        Undo
      </button>
      <button className="toast-close" aria-label="Dismiss" onClick={dismiss}>
        ×
      </button>
    </div>
  )
}
