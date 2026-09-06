import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { Block, BlockType } from '../types'
import { useStore, type Loc } from '../store'
import { carryCount } from '../week'
import { formatMinutes, stripDuration } from '../capacity'
import { looksLikeUrl, normalizeUrl } from './FormatToolbar'

export const DRAG_TYPE = 'application/x-badumching-todo'

export const TYPE_OPTIONS: { type: BlockType; label: string; keywords: string }[] = [
  { type: 'todo', label: 'To-do', keywords: 'todo task check' },
  { type: 'bullet', label: 'Bulleted list', keywords: 'bullet list ul' },
  { type: 'toggle', label: 'Toggle list', keywords: 'toggle collapse dropdown' },
  { type: 'h1', label: 'Heading 1', keywords: 'h1 heading title big' },
  { type: 'h2', label: 'Heading 2', keywords: 'h2 heading subtitle' },
  { type: 'text', label: 'Text', keywords: 'text plain paragraph' },
]

// Typed at the start of a block, followed by a space.
const MD_SHORTCUTS: [RegExp, BlockType][] = [
  [/^##$/, 'h2'],
  [/^#$/, 'h1'],
  [/^-$/, 'bullet'],
  [/^\[ ?\]$/, 'todo'],
  [/^>$/, 'toggle'],
]

function focusEnd(el: HTMLElement) {
  el.focus()
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const escAttr = (s: string) => esc(s).replace(/"/g, '&quot;')

/** Follow a link inside a block: any plain click opens it in a new tab; ⌥-click just places the caret. */
function openLinkOnClick(e: React.MouseEvent<HTMLElement>) {
  const anchor = (e.target as HTMLElement).closest('a')
  if (!anchor || !e.currentTarget.contains(anchor) || e.altKey) return
  // A drag that ended on the link was a selection, not a click to follow.
  const sel = window.getSelection()
  if (sel && !sel.isCollapsed) return
  const href = anchor.getAttribute('href') ?? ''
  if (!/^(https?:|mailto:)/i.test(href)) return
  e.preventDefault()
  window.open(href, '_blank', 'noopener')
}

function parseQuickAdd(raw: string, fallback: BlockType): { type: BlockType; text: string } {
  if (raw.startsWith('## ')) return { type: 'h2', text: raw.slice(3) }
  if (raw.startsWith('# ')) return { type: 'h1', text: raw.slice(2) }
  if (raw.startsWith('- ')) return { type: 'bullet', text: raw.slice(2) }
  if (raw.startsWith('> ')) return { type: 'toggle', text: raw.slice(2) }
  if (raw.startsWith('[] ') || raw.startsWith('[ ] ')) {
    return { type: 'todo', text: raw.slice(raw.indexOf(']') + 2) }
  }
  return { type: fallback, text: raw }
}

interface AddBlockProps {
  loc: Loc
  parentId?: string
  /** Block type created for plain text (markdown prefixes still win). */
  defaultType?: BlockType
  placeholder?: string
}

export function AddBlock({ loc, parentId, defaultType = 'todo', placeholder = '+ Add' }: AddBlockProps) {
  const addBlock = useStore((s) => s.addBlock)
  const [text, setText] = useState('')

  return (
    <input
      className="add-input"
      placeholder={placeholder}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && text.trim()) {
          const parsed = parseQuickAdd(text.trim(), defaultType)
          // "Write the docs 2h" → a to-do that will take two hours.
          const timed = parsed.type === 'todo' ? stripDuration(parsed.text) : { text: parsed.text }
          addBlock(loc, esc(timed.text), parsed.type, parentId, timed.minutes ? { minutes: timed.minutes } : undefined)
          setText('')
        }
      }}
    />
  )
}

/** Lengths the handle menu offers for a to-do; picking the current one clears it. */
const TAKES = [15, 30, 60, 120, 240]

interface Props {
  block: Block
  siblings: Block[]
  loc?: Loc // absent → read-only (archive)
  parentId?: string
  /** Extra content rendered inside the block, under the text row (e.g. board card fields). */
  footer?: ReactNode
  /** Leave nested blocks out of this rendering; something else (an idea's modal) shows them. */
  hideChildren?: boolean
  /** Pick the block up from anywhere on its row except the text, not only the handle. */
  grabAnywhere?: boolean
}

export function BlockItem({ block, siblings, loc, parentId, footer, hideChildren, grabAnywhere }: Props) {
  const insertAfter = useStore((s) => s.insertAfter)
  const updateBlock = useStore((s) => s.updateBlock)
  const indentBlock = useStore((s) => s.indentBlock)
  const outdentBlock = useStore((s) => s.outdentBlock)
  const convertBlock = useStore((s) => s.convertBlock)
  const convertMany = useStore((s) => s.convertMany)
  const deleteBlock = useStore((s) => s.deleteBlock)
  const setRepeat = useStore((s) => s.setRepeat)
  const shiftBlock = useStore((s) => s.shiftBlock)
  const focusId = useStore((s) => s.focusId)
  const setFocus = useStore((s) => s.setFocus)
  const clearFocus = useStore((s) => s.clearFocus)
  const selected = useStore((s) => s.selected)
  const toggleSelect = useStore((s) => s.toggleSelect)
  const selectRange = useStore((s) => s.selectRange)
  const setDoneMany = useStore((s) => s.setDoneMany)
  const clearSelection = useStore((s) => s.clearSelection)
  const [draggable, setDraggable] = useState(false)
  const [menuQuery, setMenuQuery] = useState<string | null>(null)
  const [menuIndex, setMenuIndex] = useState(0)
  const [typeMenu, setTypeMenu] = useState(false)
  const editorRef = useRef<HTMLDivElement>(null)

  const readOnly = !loc
  const isSelected = selected.some((r) => r.id === block.id)
  const weeks = carryCount(block)
  const carriedTitle = weeks > 1 ? `Carried over ${weeks} weeks running` : 'Carried over from last week'
  // Only a day's own top-level to-dos can repeat; events and Notes items can't.
  const canRepeat =
    !readOnly && loc.kind === 'day' && loc.day !== 'notes' && block.type === 'todo' && !parentId && !block.eventId

  useEffect(() => {
    if (!typeMenu) return
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.type-menu, .grip')) setTypeMenu(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [typeMenu])

  // The editor is uncontrolled: seed its HTML, and re-sync only while it isn't
  // being typed in (a recurring to-do's text can change from another day).
  // Re-rendering from props while focused would reset the caret on every keystroke.
  useEffect(() => {
    const el = editorRef.current
    if (el && document.activeElement !== el && el.innerHTML !== block.text) el.innerHTML = block.text
  }, [block.text])

  useEffect(() => {
    if (focusId === block.id && editorRef.current) {
      focusEnd(editorRef.current)
      clearFocus()
    }
  }, [focusId, block.id, clearFocus])

  const menuOptions =
    menuQuery === null
      ? []
      : TYPE_OPTIONS.filter(
          (o) => o.label.toLowerCase().includes(menuQuery) || o.keywords.includes(menuQuery),
        )

  // From the slash menu: the block is new, so drop the "/query" text.
  const applyType = (type: BlockType) => {
    if (!loc) return
    const el = editorRef.current!
    el.innerHTML = ''
    updateBlock(loc, block.id, { text: '' }, parentId)
    convertBlock(loc, block.id, type, parentId)
    setMenuQuery(null)
    focusEnd(el)
  }

  // From the handle's Turn into menu: keep text; apply to the whole selection.
  const turnInto = (type: BlockType) => {
    if (!loc) return
    if (isSelected && selected.length > 1) {
      convertMany(selected, type)
      clearSelection()
    } else {
      convertBlock(loc, block.id, type, parentId)
    }
    setTypeMenu(false)
  }

  const onInput = () => {
    if (!loc) return
    const el = editorRef.current!
    const plain = el.textContent ?? ''
    if (plain.startsWith('/')) {
      setMenuQuery(plain.slice(1).trim().toLowerCase())
      setMenuIndex(0)
    } else if (menuQuery !== null) {
      setMenuQuery(null)
    }
    updateBlock(loc, block.id, { text: el.innerHTML }, parentId)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!loc) return
    const plain = editorRef.current!.textContent ?? ''

    if (menuQuery !== null && menuOptions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setMenuIndex((i) => (i + 1) % menuOptions.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setMenuIndex((i) => (i - 1 + menuOptions.length) % menuOptions.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        applyType(menuOptions[menuIndex].type)
        return
      }
      if (e.key === 'Escape') {
        setMenuQuery(null)
        return
      }
    }

    if (e.key === ' ') {
      const hit = MD_SHORTCUTS.find(([re]) => re.test(plain))
      if (hit) {
        e.preventDefault()
        applyType(hit[1])
        return
      }
    }

    // ⌥↑ / ⌥↓ (Alt on Windows) moves the block a place up or down among its siblings.
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      shiftBlock(loc, block.id, e.key === 'ArrowUp' ? -1 : 1, parentId)
      setFocus(block.id)
      return
    }

    if (e.key === 'Tab') {
      e.preventDefault()
      if (e.shiftKey) {
        if (parentId) {
          outdentBlock(loc, block.id, parentId)
          setFocus(block.id)
        }
      } else if (siblings.findIndex((b) => b.id === block.id) > 0) {
        indentBlock(loc, block.id, parentId)
        setFocus(block.id)
      }
      return
    }

    // ⌘↩ / Ctrl+Enter is left for the page (a social page opens the idea with it).
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      const nextType: BlockType = block.type === 'h1' || block.type === 'h2' ? 'text' : block.type
      insertAfter(loc, block.id, nextType, parentId)
      return
    }

    if (e.key === 'Backspace' && plain === '') {
      e.preventDefault()
      const i = siblings.findIndex((b) => b.id === block.id)
      deleteBlock(loc, block.id, parentId)
      const prev = siblings[i - 1]
      if (prev) setFocus(prev.id)
    }
  }

  const children = block.children ?? []

  return (
    <li
      className={'block type-' + block.type + (block.done ? ' done' : '')}
      data-block-id={block.id}
      data-ref={loc ? JSON.stringify({ id: block.id, loc, parentId }) : undefined}
      // A selected row can be picked up anywhere, not only by its handle.
      draggable={draggable || (isSelected && !parentId)}
      onDragStart={(e) => {
        if (!loc || parentId) return
        // Dragging one of several selected blocks brings the whole selection along.
        const refs = isSelected && selected.length > 1 ? selected : undefined
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ loc, id: block.id, refs }))
        e.dataTransfer.effectAllowed = 'move'
        if (refs) {
          const badge = document.createElement('div')
          badge.className = 'drag-badge'
          badge.textContent = `${refs.length} items`
          document.body.appendChild(badge)
          e.dataTransfer.setDragImage(badge, 14, 14)
          setTimeout(() => badge.remove())
        }
      }}
      onDragEnd={() => setDraggable(false)}
      onMouseDown={(e) => {
        if (!grabAnywhere || readOnly || parentId) return
        // The text keeps its caret and selection drags; everything else on the row lifts the block.
        if ((e.target as HTMLElement).closest('.block-text, button, input, [contenteditable="true"], .tag-pop')) return
        setDraggable(true)
      }}
      onMouseUp={() => grabAnywhere && setDraggable(false)}
    >
      <div
        className={'block-row' + (isSelected ? ' selected' : '')}
        onMouseDown={(e) => {
          if (readOnly || !(e.shiftKey || e.metaKey || e.ctrlKey)) return
          const target = e.target as HTMLElement
          // The handle has its own selection handling; a caret in this text keeps native ⇧-click.
          if (target.closest('.grip')) return
          if (target.closest('.block-text') && document.activeElement === editorRef.current) return
          e.preventDefault()
          const ref = { id: block.id, loc: loc!, parentId }
          if (e.shiftKey) selectRange(ref)
          else toggleSelect(ref)
        }}
      >
        {!readOnly && (
          <span
            className="grip"
            title="Click to turn into · drag to move or reorder · ⌥↑↓ to nudge · ⇧click to select"
            onMouseDown={() => !parentId && setDraggable(true)}
            onMouseUp={() => setDraggable(false)}
            onClick={(e) => {
              e.stopPropagation()
              if (e.shiftKey || e.metaKey || e.ctrlKey) {
                const ref = { id: block.id, loc: loc!, parentId }
                if (e.shiftKey) selectRange(ref)
                else toggleSelect(ref)
                return
              }
              if (!isSelected && selected.length) clearSelection()
              setTypeMenu((o) => !o)
            }}
          >
            ⋮⋮
          </span>
        )}
        {block.type === 'todo' && (
          <button
            className="check"
            disabled={readOnly}
            aria-label={block.done ? 'Mark not done' : 'Mark done'}
            onClick={(e) => {
              if (e.shiftKey || e.metaKey || e.ctrlKey || !loc) return
              // Part of a selection: one checkbox speaks for all of them.
              if (isSelected && selected.length > 1) setDoneMany(selected, !block.done)
              else updateBlock(loc, block.id, { done: !block.done }, parentId)
            }}
          >
            {block.done && (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <path d="M1.5 5.5L4 8l4.5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        )}
        {block.type === 'bullet' && <span className="marker">•</span>}
        {block.type === 'toggle' && (
          <button
            className={'toggle-caret' + (block.collapsed ? '' : ' open')}
            aria-label={block.collapsed ? 'Expand' : 'Collapse'}
            onClick={() => loc && updateBlock(loc, block.id, { collapsed: !block.collapsed }, parentId)}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
              <path d="M4.2 2.2 9.3 6l-5.1 3.8z" />
            </svg>
          </button>
        )}
        <div
          ref={editorRef}
          className={'block-text ' + block.type}
          contentEditable={!readOnly}
          suppressContentEditableWarning
          onInput={onInput}
          onKeyDown={onKeyDown}
          onBlur={() => setMenuQuery(null)}
          onClick={openLinkOnClick}
          onPaste={(e) => {
            e.preventDefault()
            const text = e.clipboardData.getData('text/plain')
            const url = looksLikeUrl(text) ? normalizeUrl(text) : null
            if (url) {
              // A pasted URL links the selected text, or drops in as a link of its own.
              const sel = window.getSelection()
              if (sel && !sel.isCollapsed) document.execCommand('createLink', false, url)
              else document.execCommand('insertHTML', false, `<a href="${escAttr(url)}">${esc(text.trim())}</a>`)
              return
            }
            document.execCommand('insertText', false, text)
          }}
        />
        {block.carried && (
          <span className="carried" title={carriedTitle} aria-label={carriedTitle}>
            <span aria-hidden="true">↺</span>
            {weeks > 1 && <span className="carried-n">{weeks}</span>}
          </span>
        )}
        {block.routineId && (
          <span className="repeat" title="Repeats every weekday" aria-label="Repeats every weekday">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M13 8a5 5 0 0 1-8.6 3.5M3 8a5 5 0 0 1 8.6-3.5" />
              <path d="M11.5 1.8v2.9h-2.9M4.5 14.2v-2.9h2.9" />
            </svg>
          </span>
        )}
        {!readOnly && (
          <button
            className="remove"
            aria-label="Delete"
            onClick={() => loc && deleteBlock(loc, block.id, parentId)}
          >
            ×
          </button>
        )}
        {typeMenu && (
          <div className="slash-menu type-menu" onMouseDown={(e) => e.stopPropagation()}>
            <div className="menu-label">
              {isSelected && selected.length > 1 ? `Turn ${selected.length} into` : 'Turn into'}
            </div>
            {TYPE_OPTIONS.map((o) => (
              <button
                key={o.type}
                className={o.type === block.type && !(isSelected && selected.length > 1) ? 'sel' : ''}
                onClick={() => turnInto(o.type)}
              >
                {o.label}
              </button>
            ))}
            {block.type === 'todo' && !(isSelected && selected.length > 1) && (
              <>
                <div className="menu-label">Takes</div>
                <div className="menu-row">
                  {TAKES.map((m) => (
                    <button
                      key={m}
                      className={block.minutes === m ? 'sel' : ''}
                      onClick={() => {
                        updateBlock(loc!, block.id, { minutes: block.minutes === m ? undefined : m }, parentId)
                        setTypeMenu(false)
                      }}
                    >
                      {formatMinutes(m)}
                    </button>
                  ))}
                </div>
              </>
            )}
            {canRepeat && (
              <>
                <div className="menu-label">Repeat</div>
                <button
                  className={block.routineId ? 'sel' : ''}
                  onClick={() => {
                    setRepeat(loc!, block.id, !block.routineId)
                    setTypeMenu(false)
                  }}
                >
                  {block.routineId ? 'Stop repeating' : 'Every weekday'}
                </button>
              </>
            )}
          </div>
        )}
        {menuQuery !== null && menuOptions.length > 0 && (
          <div className="slash-menu">
            {menuOptions.map((o, i) => (
              <button
                key={o.type}
                className={i === menuIndex ? 'sel' : ''}
                onMouseDown={(e) => {
                  e.preventDefault()
                  applyType(o.type)
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {footer}
      {!hideChildren &&
        (block.type === 'toggle'
          ? !block.collapsed && (loc !== undefined || children.length > 0)
          : children.length > 0) && (
        <div className={block.type === 'toggle' ? 'toggle-children' : 'nest-children'}>
          <ul className="todos">
            {children.map((c) => (
              <BlockItem key={c.id} block={c} siblings={children} loc={loc} parentId={block.id} />
            ))}
          </ul>
          {loc && block.type === 'toggle' && <AddBlock loc={loc} parentId={block.id} />}
        </div>
      )}
    </li>
  )
}
