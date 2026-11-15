import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { buildIndex, search, type Entry, type EntryIcon } from '../search'

/** Scroll a block into view and flash it; if it isn't rendered, fall back to the nearest block above it. */
function revealBlock(ids: string[], attempt = 0) {
  for (const id of ids) {
    const el = document.querySelector<HTMLElement>(`[data-block-id="${id}"]`)
    if (!el) continue
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.classList.add('flash')
    window.setTimeout(() => el.classList.remove('flash'), 1700)
    return
  }
  // The destination view may still be rendering.
  if (attempt < 8) window.setTimeout(() => revealBlock(ids, attempt + 1), 60)
}

/** The typed text, lit up inside a result's title. */
function Highlight({ text, query }: { text: string; query: string }): ReactNode {
  const q = query.trim().toLowerCase()
  if (!q) return text
  const lower = text.toLowerCase()
  const at = lower.indexOf(q)
  const ranges: [number, number][] = []
  if (at >= 0) ranges.push([at, at + q.length])
  else {
    for (const t of q.split(/\s+/)) {
      const i = lower.indexOf(t)
      if (i >= 0) ranges.push([i, i + t.length])
    }
    ranges.sort((a, b) => a[0] - b[0])
  }
  if (!ranges.length) return text
  const parts: ReactNode[] = []
  let cursor = 0
  ranges.forEach(([s, e], i) => {
    if (s < cursor) return
    if (s > cursor) parts.push(text.slice(cursor, s))
    parts.push(<mark key={i}>{text.slice(s, e)}</mark>)
    cursor = e
  })
  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}

function Icon({ name }: { name: EntryIcon }) {
  const shared = {
    width: 14,
    height: 14,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }
  switch (name) {
    case 'todo':
      return (
        <svg {...shared}>
          <rect x="2.5" y="2.5" width="11" height="11" rx="3" />
          <path d="M5.5 8.2 7.3 10l3.4-4" />
        </svg>
      )
    case 'text':
      return (
        <svg {...shared}>
          <path d="M3 4.5h10M3 8h10M3 11.5h6" />
        </svg>
      )
    case 'page':
      return (
        <svg {...shared}>
          <path d="M4 1.5h5.5L13 5v9.5H4z" />
          <path d="M9.5 1.5V5H13" />
        </svg>
      )
    case 'journal':
      return (
        <svg {...shared}>
          <path d="M3 2.5h8a2 2 0 0 1 2 2v9h-8a2 2 0 0 1-2-2z" />
          <path d="M5.5 2.5v11" />
        </svg>
      )
    case 'board':
      return (
        <svg {...shared}>
          <rect x="1.5" y="2.5" width="3.6" height="11" rx="1" />
          <rect x="6.2" y="2.5" width="3.6" height="7.5" rx="1" />
          <rect x="10.9" y="2.5" width="3.6" height="9.5" rx="1" />
        </svg>
      )
    case 'gantt':
    case 'task':
      return (
        <svg {...shared} strokeWidth={2.2}>
          <path d="M2 4h6.5M5.5 8h8M2.5 12h5" />
        </svg>
      )
    case 'social':
      return (
        <svg {...shared}>
          <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
          <path d="M5.3 10.7a3.8 3.8 0 0 1 0-5.4M10.7 5.3a3.8 3.8 0 0 1 0 5.4" />
        </svg>
      )
    case 'week':
      return (
        <svg {...shared}>
          <rect x="2" y="3" width="12" height="11" rx="2" />
          <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
        </svg>
      )
    case 'cmd':
      return (
        <svg {...shared}>
          <path d="M6 3 3 8l3 5M10 3l3 5-3 5" />
        </svg>
      )
  }
}

/**
 * ⌘K: one box that finds anything in the planner (this week, pages, journal
 * entries, past weeks) and runs a few commands. Type, arrow, Enter.
 */
export function CommandPalette() {
  const open = useStore((s) => s.palette)
  const setPalette = useStore((s) => s.setPalette)
  const data = useStore((s) => s.data)
  const setView = useStore((s) => s.setView)
  const setReviewOpen = useStore((s) => s.setReviewOpen)
  const setTheme = useStore((s) => s.setTheme)
  const addList = useStore((s) => s.addList)
  const updateBlock = useStore((s) => s.updateBlock)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const entries = useMemo(() => (open ? buildIndex(data) : []), [data, open])
  const pageNames = useMemo(() => data.lists.map((l) => l.name), [data.lists])
  const groups = useMemo(() => (open ? search(entries, query, pageNames) : []), [entries, query, pageNames, open])
  const flat = useMemo(() => groups.flatMap((g) => g.entries), [groups])

  // Each opening starts clean; each keystroke resets the cursor to the best match.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setQuery('')
      setIndex(0)
    }
  }
  const type = (value: string) => {
    setQuery(value)
    setIndex(0)
  }

  // Keep the active row in view while arrowing.
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [index, flat])

  if (!open) return null

  const close = () => setPalette(false)

  const run = (e: Entry) => {
    close()
    // Going somewhere means out from under the review sheet, if it is up.
    if (e.command !== 'review') setReviewOpen(false)
    if (e.kind === 'command') {
      if (e.command === 'week') setView({ name: 'week' })
      else if (e.command === 'review') setReviewOpen(true)
      else if (e.command?.startsWith('theme:')) setTheme(e.command.slice(6) as 'light' | 'dark' | 'system')
      else if (e.command === 'create-page') addList(query.trim(), 'doc')
      return
    }
    if (e.view) setView(e.view)
    if (e.blockId) {
      // Open any collapsed toggle on the way down, where the block is editable.
      if (e.loc) {
        for (const a of e.ancestors ?? []) {
          if (a.collapsed) updateBlock(e.loc, a.id, { collapsed: false }, a.parentId)
        }
      }
      revealBlock([e.blockId, ...(e.ancestors ?? []).map((a) => a.id)])
    }
  }

  const onKeyDown = (ev: React.KeyboardEvent) => {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault()
      if (flat.length) setIndex((i) => (i + 1) % flat.length)
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault()
      if (flat.length) setIndex((i) => (i - 1 + flat.length) % flat.length)
    } else if (ev.key === 'Enter') {
      ev.preventDefault()
      const hit = flat[index]
      if (hit) run(hit)
    } else if (ev.key === 'Escape') {
      ev.preventDefault()
      close()
    }
  }

  let row = -1
  const activeId = flat[index] ? `pal-${flat[index].id}` : undefined

  return (
    <div className="palette-overlay" onMouseDown={(ev) => ev.target === ev.currentTarget && close()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search">
        <div className="palette-input-row">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <circle cx="7" cy="7" r="4.3" />
            <path d="M10.3 10.3 13.5 13.5" />
          </svg>
          <input
            ref={inputRef}
            className="palette-input"
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            placeholder="Search this week, pages, journals, past weeks…"
            value={query}
            onChange={(ev) => type(ev.target.value)}
            onKeyDown={onKeyDown}
          />
          <kbd className="key">esc</kbd>
        </div>
        <div className="palette-list" id="palette-list" role="listbox" ref={listRef}>
          {groups.length === 0 && (
            <div className="palette-empty">Nothing matches “{query.trim()}”.</div>
          )}
          {groups.map((g) => (
            <div key={g.section} className="palette-group">
              <div className="menu-label">{g.section}</div>
              {g.entries.map((e) => {
                row++
                const sel = row === index
                const i = row
                return (
                  <div
                    key={e.id}
                    id={`pal-${e.id}`}
                    role="option"
                    aria-selected={sel}
                    className={'palette-row' + (sel ? ' sel' : '') + (e.done ? ' done' : '')}
                    onMouseMove={() => i !== index && setIndex(i)}
                    onClick={() => run(e)}
                  >
                    <span className="palette-icon">
                      <Icon name={e.icon} />
                    </span>
                    <span className="palette-title">
                      <Highlight text={e.title} query={query} />
                    </span>
                    {e.where && <span className="palette-where">{e.where}</span>}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
        <div className="palette-foot">
          <span>
            <kbd className="key">↑</kbd>
            <kbd className="key">↓</kbd> move
          </span>
          <span>
            <kbd className="key">↵</kbd> open
          </span>
          <span>
            <kbd className="key">esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  )
}
