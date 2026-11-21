import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { normalizeUrl } from '../text'
import { COLORS, anchorAt, editableHost, editableRange, exec, restoreRange, toggleCode } from '../format'
import { isEnter } from '../keys'

/**
 * Floating bold/italic/underline/strike/code/link/colour bar shown over a text selection in any
 * block outside a page: pages have a toolbar of their own pinned above the text.
 */
export function FormatToolbar() {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  // Open link field: the URL being typed, and whether the selection already sat in a link.
  const [link, setLink] = useState<{ url: string; existing: boolean } | null>(null)
  const linkOpen = useRef(false)
  useEffect(() => {
    linkOpen.current = link !== null
  }, [link])
  // The text selection, kept while the URL field has focus so it can be put back.
  const savedRange = useRef<Range | null>(null)
  const linkInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onSelectionChange = () => {
      // While the URL field owns focus the document selection sits in it; keep the bar where it was.
      if (linkOpen.current) return
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return setPos(null)
      const host = editableHost(sel.anchorNode)
      if (!host || host.closest('.doc-body')) return setPos(null)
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
    const at = editableRange()
    if (!at) return
    const range = at.range.cloneRange()
    const anchor = anchorAt(range.startContainer)
    // Editing an existing link acts on the whole link, not just the part that was selected.
    if (anchor && at.host.contains(anchor)) range.selectNodeContents(anchor)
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
    exec(name, value)
  }

  const applyLink = () => {
    const url = normalizeUrl(link?.url ?? '')
    restoreRange(savedRange.current)
    if (url) exec('createLink', url)
    else exec('unlink')
    setLink(null)
  }

  const removeLink = () => {
    restoreRange(savedRange.current)
    exec('unlink')
    setLink(null)
  }

  const cancelLink = () => {
    restoreRange(savedRange.current)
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
              if (isEnter(e)) {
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
          <button title="Underline (⌘U)" onMouseDown={cmd('underline')}>
            <u>U</u>
          </button>
          <button title="Strikethrough" onMouseDown={cmd('strikeThrough')}>
            <s>S</s>
          </button>
          <button title="Code" onMouseDown={(e) => { e.preventDefault(); toggleCode() }}>
            <code>&lt;&gt;</code>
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
