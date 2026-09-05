import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const COLORS = [
  { name: 'Default', value: 'inherit' },
  { name: 'Gray', value: '#8a8577' },
  { name: 'Red', value: '#e5484d' },
  { name: 'Amber', value: '#d97706' },
  { name: 'Green', value: '#30a46c' },
  { name: 'Blue', value: '#3b82f6' },
  { name: 'Purple', value: '#8b5cf6' },
  { name: 'Pink', value: '#e93d82' },
]

/** True for a bare URL pasted on its own ("https://…" or "www.…", no spaces). */
export const looksLikeUrl = (s: string): boolean => /^(https?:\/\/|www\.)\S+$/i.test(s.trim())

/** Adds https:// when the scheme is missing; refuses anything that isn't web or mail. */
export function normalizeUrl(raw: string): string | null {
  const v = raw.trim()
  if (!v) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v
  return /^(https?:|mailto:)/i.test(withScheme) ? withScheme : null
}

/** Floating bold/italic/strike/link/color bar shown over a text selection in any block. */
export function FormatToolbar() {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  // Open link field: the URL being typed, and whether the selection already sat in a link.
  const [link, setLink] = useState<{ url: string; existing: boolean } | null>(null)
  const linkOpen = useRef(false)
  linkOpen.current = link !== null
  // The text selection, kept while the URL field has focus so it can be put back.
  const savedRange = useRef<Range | null>(null)
  const linkInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onSelectionChange = () => {
      // While the URL field owns focus the document selection sits in it; keep the bar where it was.
      if (linkOpen.current) return
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return setPos(null)
      const node = sel.anchorNode
      const el = node instanceof Element ? node : node?.parentElement
      if (!el?.closest('.block-text[contenteditable="true"]')) return setPos(null)
      const rect = sel.getRangeAt(0).getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) return setPos(null)
      setPos({ x: rect.left + rect.width / 2, y: rect.top })
    }
    document.addEventListener('selectionchange', onSelectionChange)
    return () => document.removeEventListener('selectionchange', onSelectionChange)
  }, [])

  // Select the field's contents when it opens (not on every keystroke, which would clobber typing).
  const fieldOpen = link !== null
  useEffect(() => {
    if (fieldOpen) linkInput.current?.select()
  }, [fieldOpen])

  const openLink = () => {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return
    const range = sel.getRangeAt(0).cloneRange()
    const node = sel.anchorNode
    const el = node instanceof Element ? node : node?.parentElement
    const anchor = el?.closest('a')
    // Editing an existing link acts on the whole link, not just the part that was selected.
    if (anchor) range.selectNodeContents(anchor)
    savedRange.current = range
    setLink({ url: anchor?.getAttribute('href') ?? '', existing: !!anchor })
  }

  // ⌘K / Ctrl+K on a selection opens the link field.
  useEffect(() => {
    if (!pos || link) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        openLink()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  if (!pos) return null

  const cmd = (name: string, value?: string) => (e: React.MouseEvent) => {
    // mousedown + preventDefault keeps the text selection alive.
    e.preventDefault()
    document.execCommand('styleWithCSS', false, name === 'foreColor' ? 'true' : 'false')
    document.execCommand(name, false, value)
  }

  // Focus the block again and put the saved selection back so execCommand acts on it.
  const restoreSelection = () => {
    const range = savedRange.current
    const sel = window.getSelection()
    if (!range || !sel) return
    const start = range.startContainer
    const host = (start instanceof Element ? start : start.parentElement)?.closest<HTMLElement>('.block-text')
    host?.focus()
    sel.removeAllRanges()
    sel.addRange(range)
  }

  const applyLink = () => {
    const url = normalizeUrl(link?.url ?? '')
    restoreSelection()
    if (url) document.execCommand('createLink', false, url)
    else document.execCommand('unlink')
    setLink(null)
  }

  const removeLink = () => {
    restoreSelection()
    document.execCommand('unlink')
    setLink(null)
  }

  const cancelLink = () => {
    restoreSelection()
    setLink(null)
  }

  return createPortal(
    <div
      className="fmt-bar"
      style={{ left: pos.x, top: pos.y }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {link ? (
        <div className="fmt-link">
          <input
            ref={linkInput}
            value={link.url}
            placeholder="Paste or type a link"
            spellCheck={false}
            // Let the field take focus; the bar's mousedown guard would otherwise block it.
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => setLink({ ...link, url: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                applyLink()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                cancelLink()
              }
            }}
            onBlur={() => setLink(null)}
          />
          <button className="apply" onMouseDown={(e) => { e.preventDefault(); applyLink() }}>
            {link.existing ? 'Update' : 'Link'}
          </button>
          {link.existing && (
            <button onMouseDown={(e) => { e.preventDefault(); removeLink() }}>Remove</button>
          )}
        </div>
      ) : (
        <>
          <button title="Bold (⌘B)" onMouseDown={cmd('bold')}>
            <b>B</b>
          </button>
          <button title="Italic (⌘I)" onMouseDown={cmd('italic')}>
            <i>i</i>
          </button>
          <button title="Strikethrough" onMouseDown={cmd('strikeThrough')}>
            <s>S</s>
          </button>
          <button title="Link (⌘K)" onMouseDown={(e) => { e.preventDefault(); openLink() }}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6.5 9.5a3 3 0 0 0 4.2.2l2-2a3 3 0 0 0-4.2-4.2l-1 1" />
              <path d="M9.5 6.5a3 3 0 0 0-4.2-.2l-2 2a3 3 0 0 0 4.2 4.2l1-1" />
            </svg>
          </button>
          <span className="fmt-sep" />
          {COLORS.map((c) => (
            <button
              key={c.name}
              className="fmt-color"
              title={c.name}
              style={{ color: c.value === 'inherit' ? 'var(--text)' : c.value }}
              onMouseDown={cmd('foreColor', c.value)}
            >
              A
            </button>
          ))}
        </>
      )}
    </div>,
    document.body,
  )
}
