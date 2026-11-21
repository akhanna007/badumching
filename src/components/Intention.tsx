import { useLayoutEffect, useRef } from 'react'
import { useStore } from '../store'
import { isEnter } from '../keys'

const PLACEHOLDER = 'Set an intention for the week…'

/** One editable line under the week title: what this week is for. Plain text, saved as you type. */
export function Intention({ text, readOnly = false }: { text?: string; readOnly?: boolean }) {
  const setIntention = useStore((s) => s.setIntention)
  const ref = useRef<HTMLParagraphElement>(null)
  const value = text ?? ''

  // The line owns its text while focused; store changes (sync, undo) land once it is not.
  useLayoutEffect(() => {
    const el = ref.current
    if (el && document.activeElement !== el && el.textContent !== value) el.textContent = value
  }, [value])

  if (readOnly) return value ? <p className="week-intention">{value}</p> : null

  return (
    <p
      ref={ref}
      className="week-intention"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label="Intention for the week"
      data-placeholder={PLACEHOLDER}
      spellCheck
      onInput={(e) => setIntention(e.currentTarget.textContent ?? '')}
      onKeyDown={(e) => {
        if (isEnter(e) || e.key === 'Escape') {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      onBlur={(e) => {
        const el = e.currentTarget
        const clean = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
        if (el.textContent !== clean) el.textContent = clean
        setIntention(clean)
      }}
      onPaste={(e) => {
        // One line of plain text, whatever was copied.
        e.preventDefault()
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' '))
      }}
    />
  )
}
