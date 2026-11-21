import { useEffect, useRef } from 'react'
import { asOneBlock } from '../paste'
import { isEnter } from '../keys'

/**
 * A block's text as a large title, editable in place: a post or a card opened into its own window.
 * Enter moves on to whatever comes next (the notes) rather than breaking the line, and a paste of
 * several lines stays one text with line breaks.
 */
export function TitleEditor({
  html,
  onChange,
  onEnter,
  label = 'Idea',
  placeholder = 'Untitled idea',
}: {
  html: string
  onChange(html: string): void
  onEnter(): void
  label?: string
  placeholder?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Uncontrolled like BlockItem's editor: re-sync only while it isn't being typed in.
  useEffect(() => {
    const el = ref.current
    if (el && document.activeElement !== el && el.innerHTML !== html) el.innerHTML = html
  }, [html])
  return (
    <div
      ref={ref}
      className="block-text idea-title"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={label}
      data-placeholder={placeholder}
      onInput={(e) => onChange(e.currentTarget.innerHTML)}
      onKeyDown={(e) => {
        if (isEnter(e)) {
          e.preventDefault()
          onEnter()
        }
      }}
      onPaste={(e) => {
        e.preventDefault()
        const one = asOneBlock(e.clipboardData)
        if (one) document.execCommand('insertHTML', false, one)
      }}
    />
  )
}
