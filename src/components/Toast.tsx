import { useEffect } from 'react'
import { useStore } from '../store'

/** Bottom-center notice: a deletion with a way back for anyone who does not reach for ⌘Z, or a notice with its own action. */
export function Toast() {
  const notice = useStore((s) => s.notice)
  const dismiss = useStore((s) => s.dismissNotice)
  const undo = useStore((s) => s.undo)

  useEffect(() => {
    if (!notice) return
    // An offered action stays up longer than an undo.
    const timer = window.setTimeout(dismiss, notice.action ? 15000 : 6000)
    return () => window.clearTimeout(timer)
  }, [notice, dismiss])

  if (!notice) return null

  return (
    <div className="toast" role="status" key={notice.id}>
      <span className="toast-text">{notice.text}</span>
      {notice.action ? (
        <button className="toast-undo" onClick={notice.action.run}>
          {notice.action.label}
        </button>
      ) : (
        <button className="toast-undo" onClick={() => undo()}>
          Undo
        </button>
      )}
      <button className="toast-close" aria-label="Dismiss" onClick={dismiss}>
        ×
      </button>
    </div>
  )
}
