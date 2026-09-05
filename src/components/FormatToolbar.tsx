import { useEffect, useState } from 'react'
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

/** Floating bold/italic/strike/color bar shown over a text selection in any block. */
export function FormatToolbar() {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const onSelectionChange = () => {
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

  if (!pos) return null

  const cmd = (name: string, value?: string) => (e: React.MouseEvent) => {
    // mousedown + preventDefault keeps the text selection alive.
    e.preventDefault()
    document.execCommand('styleWithCSS', false, name === 'foreColor' ? 'true' : 'false')
    document.execCommand(name, false, value)
  }

  return createPortal(
    <div
      className="fmt-bar"
      style={{ left: pos.x, top: pos.y }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <button title="Bold (⌘B)" onMouseDown={cmd('bold')}>
        <b>B</b>
      </button>
      <button title="Italic (⌘I)" onMouseDown={cmd('italic')}>
        <i>i</i>
      </button>
      <button title="Strikethrough" onMouseDown={cmd('strikeThrough')}>
        <s>S</s>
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
    </div>,
    document.body,
  )
}
