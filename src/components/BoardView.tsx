import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Block, BoardColumn, BoardTag, CardFieldDef, CardFieldType, List } from '../types'
import { TAG_COLORS, useStore, type Loc } from '../store'
import { parseISODate } from '../week'
import { formatEstimate, parseEstimate } from '../workback'
import { plainText } from '../text'
import { AddBlock, BlockItem } from './BlockItem'
import { DropLine, useTodoDrop } from './TodoSection'
import { TitleEditor } from './TitleEditor'
import { isEnter } from '../keys'
import { Modal } from './Modal'

/** Browsers with `field-sizing: content` grow the field in CSS (.cf-text asks for it); a height set here would override that. */
const sizesItself = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content')

/** A text field grows with what is typed into it instead of scrolling it off sideways: the fallback for browsers without field-sizing. */
const autosize = (el: HTMLTextAreaElement | null) => {
  if (!el || sizesItself) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

// Notion-ish status colors, cycled by column position.
const COLUMN_COLORS = ['#8a8577', '#d97706', '#30a46c', '#3b82f6', '#8b5cf6', '#e93d82']

const DAY = 86_400_000

function FieldIcon({ type }: { type: CardFieldType }) {
  const shared = {
    width: 12,
    height: 12,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'cf-icon',
    'aria-hidden': true,
  }
  if (type === 'person') {
    return (
      <svg {...shared}>
        <circle cx="8" cy="5" r="3" />
        <path d="M2.5 14a5.5 5.5 0 0 1 11 0" />
      </svg>
    )
  }
  if (type === 'date') {
    return (
      <svg {...shared}>
        <rect x="2" y="3" width="12" height="11" rx="2" />
        <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
      </svg>
    )
  }
  if (type === 'tags') {
    return (
      <svg {...shared}>
        <path d="M2 2h5.2L14 8.8a1.4 1.4 0 0 1 0 2L10.8 14a1.4 1.4 0 0 1-2 0L2 7.2z" />
        <circle cx="5.3" cy="5.3" r="1" fill="currentColor" stroke="none" />
      </svg>
    )
  }
  if (type === 'estimate') {
    return (
      <svg {...shared}>
        <circle cx="8" cy="8" r="6" />
        <path d="M8 4.5V8l2.5 1.5" />
      </svg>
    )
  }
  if (type === 'depends') {
    return (
      <svg {...shared}>
        <circle cx="4" cy="8" r="2" />
        <path d="M6 8h6M9.5 5.5 12 8l-2.5 2.5" />
      </svg>
    )
  }
  return (
    <svg {...shared}>
      <path d="M2 4h12M2 8h12M2 12h7" />
    </svg>
  )
}

const hueOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)

export const tagChipStyle = (color: string) => ({
  color,
  background: `color-mix(in srgb, ${color} 16%, transparent)`,
})

/**
 * Date value rendered as a chip that colors itself when due soon or overdue. The field stays a field
 * while it has focus, so a date typed in piece by piece is not swapped for the chip half way through.
 */
function DueField({ loc, block, def }: { loc: Loc; block: Block; def: CardFieldDef }) {
  const updateBlock = useStore((s) => s.updateBlock)
  const [editing, setEditing] = useState(false)
  const value = block.fields?.[def.id] ?? ''
  const set = (v: string) => updateBlock(loc, block.id, { fields: { ...block.fields, [def.id]: v } })

  if (!value || editing) {
    return (
      <input
        type="date"
        className="cf-input"
        autoFocus={editing}
        value={value}
        onChange={(e) => set(e.target.value)}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
      />
    )
  }
  const due = parseISODate(value)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const diff = Math.round((due.getTime() - today) / DAY)
  const status = diff < 0 ? ' overdue' : diff <= 1 ? ' soon' : ''
  return (
    <button className={'due-chip' + status} title={`${def.name}: ${value}`} onClick={() => setEditing(true)}>
      {due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
      {diff < 0 ? ' · overdue' : diff === 0 ? ' · today' : ''}
    </button>
  )
}

/** One array for every page without tags: a selector that made a new one each time would never settle. */
const NO_TAGS: BoardTag[] = []

/** Find, create, toggle, recolor, rename and delete tags; social pages also set a weekly target per tag. */
export function TagPicker({
  listId,
  selected,
  onToggle,
  onClose,
  withTargets = false,
}: {
  listId: string
  selected: string[]
  onToggle(tagId: string): void
  onClose(): void
  withTargets?: boolean
}) {
  const tags = useStore((s) => s.data.lists.find((l) => l.id === listId)?.tags ?? NO_TAGS)
  const addBoardTag = useStore((s) => s.addBoardTag)
  const renameBoardTag = useStore((s) => s.renameBoardTag)
  const setTagColor = useStore((s) => s.setTagColor)
  const setTagTarget = useStore((s) => s.setTagTarget)
  const deleteBoardTag = useStore((s) => s.deleteBoardTag)
  const [query, setQuery] = useState('')
  const [colorFor, setColorFor] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.tag-pop, .tags-value')) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const q = query.trim().toLowerCase()
  const filtered = q ? tags.filter((t) => t.name.toLowerCase().includes(q)) : tags
  const exact = tags.find((t) => t.name.toLowerCase() === q)

  const create = () => {
    const name = query.trim()
    if (!name) return
    const existing = tags.find((t) => t.name.toLowerCase() === name.toLowerCase())
    onToggle(existing ? existing.id : addBoardTag(listId, name))
    setQuery('')
  }

  return (
    <div className="tag-pop">
      <input
        className="tag-search"
        autoFocus
        placeholder="Find or create a tag…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => isEnter(e) && create()}
      />
      {filtered.map((t: BoardTag) => (
        <div key={t.id}>
          <div className="tag-row">
            <button
              className="tag-dot"
              title="Change color"
              style={{ background: t.color }}
              onClick={() => setColorFor(colorFor === t.id ? null : t.id)}
            />
            {renaming === t.id ? (
              <input
                className="tag-rename"
                autoFocus
                value={t.name}
                onChange={(e) => renameBoardTag(listId, t.id, e.target.value)}
                onBlur={() => setRenaming(null)}
                onKeyDown={(e) => (isEnter(e) || e.key === 'Escape') && setRenaming(null)}
              />
            ) : (
              <button
                className="tag-row-name"
                title="Click to toggle · double-click to rename"
                onClick={() => onToggle(t.id)}
                onDoubleClick={() => setRenaming(t.id)}
              >
                <span className="tag-chip" style={tagChipStyle(t.color)}>
                  {t.name}
                </span>
              </button>
            )}
            {selected.includes(t.id) && <span className="tag-check">✓</span>}
            {withTargets && (
              <input
                className="tag-target"
                type="number"
                min={0}
                inputMode="numeric"
                placeholder="/wk"
                title="Posts a week"
                aria-label={`${t.name} posts a week`}
                value={t.target ?? ''}
                onChange={(e) =>
                  setTagTarget(listId, t.id, e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)))
                }
              />
            )}
            <button
              className="remove"
              aria-label="Delete tag"
              onClick={() => confirm(`Delete the “${t.name}” tag everywhere on this board?`) && deleteBoardTag(listId, t.id)}
            >
              ×
            </button>
          </div>
          {colorFor === t.id && (
            <div className="tag-colors">
              {TAG_COLORS.map((c) => (
                <button
                  key={c}
                  className={'tag-color' + (t.color === c ? ' sel' : '')}
                  style={{ background: c }}
                  aria-label={c}
                  onClick={() => {
                    setTagColor(listId, t.id, c)
                    setColorFor(null)
                  }}
                />
              ))}
            </div>
          )}
        </div>
      ))}
      {q && !exact && (
        <button className="tag-create" onClick={create}>
          Create “{query.trim()}”
        </button>
      )}
    </div>
  )
}

function TagsField({
  listId,
  loc,
  block,
  def,
  tags,
}: {
  listId: string
  loc: Loc
  block: Block
  def: CardFieldDef
  tags: BoardTag[]
}) {
  const updateBlock = useStore((s) => s.updateBlock)
  const [open, setOpen] = useState(false)
  const ids = (block.fields?.[def.id] ?? '').split(',').filter(Boolean)
  const selectedTags = ids.map((id) => tags.find((t) => t.id === id)).filter(Boolean) as BoardTag[]

  const toggle = (tagId: string) => {
    const next = ids.includes(tagId) ? ids.filter((i) => i !== tagId) : [...ids, tagId]
    updateBlock(loc, block.id, { fields: { ...block.fields, [def.id]: next.join(',') } })
  }

  return (
    <div className="card-field tags-field">
      <FieldIcon type="tags" />
      <button className="tags-value" onClick={() => setOpen((o) => !o)}>
        {selectedTags.length > 0 ? (
          selectedTags.map((t) => (
            <span key={t.id} className="tag-chip" style={tagChipStyle(t.color)}>
              {t.name}
            </span>
          ))
        ) : (
          <span className="cf-placeholder">{def.name}</span>
        )}
      </button>
      {open && (
        <TagPicker listId={listId} selected={ids} onToggle={toggle} onClose={() => setOpen(false)} />
      )}
    </div>
  )
}

/**
 * Working-day estimate: a chip once it reads as a number of days, a field until then or while editing.
 * Editing starts on focus, not only from the chip: otherwise the first digit of "10" already reads
 * as a number, the field turns into the chip under the caret, and the second digit is lost.
 */
function EstimateField({ loc, block, def }: { loc: Loc; block: Block; def: CardFieldDef }) {
  const updateBlock = useStore((s) => s.updateBlock)
  const [editing, setEditing] = useState(false)
  const value = block.fields?.[def.id] ?? ''
  const days = parseEstimate(value)
  const set = (v: string) => updateBlock(loc, block.id, { fields: { ...block.fields, [def.id]: v } })

  if (!value || editing || days == null) {
    return (
      <input
        className="cf-input"
        inputMode="decimal"
        autoFocus={editing}
        placeholder={`${def.name} (days)`}
        value={value}
        onChange={(e) => set(e.target.value)}
        onFocus={() => setEditing(true)}
        onBlur={() => {
          // Keep the number of days, so "2w" reads back as 10d everywhere.
          if (days != null && String(days) !== value) set(String(days))
          setEditing(false)
        }}
        onKeyDown={(e) => isEnter(e) && e.currentTarget.blur()}
      />
    )
  }
  return (
    <button className="due-chip" title={`${def.name}: ${formatEstimate(days)}`} onClick={() => setEditing(true)}>
      {formatEstimate(days)}
    </button>
  )
}

/** Every card on the board but this one, by title with its column, to pick what this card waits for. */
function CardPicker({
  listId,
  selfId,
  selected,
  onToggle,
  onClose,
}: {
  listId: string
  selfId: string
  selected: string[]
  onToggle(id: string): void
  onClose(): void
}) {
  const columns = useStore((s) => s.data.lists.find((l) => l.id === listId)?.columns)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.dep-pop, .deps-value')) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const q = query.trim().toLowerCase()
  const options = (columns ?? []).flatMap((c) =>
    c.blocks
      .filter((b) => b.id !== selfId)
      .map((b) => ({ id: b.id, name: plainText(b.text) || 'Untitled card', column: c.name })),
  )
  const shown = q ? options.filter((o) => o.name.toLowerCase().includes(q)) : options

  return (
    <div className="tag-pop dep-pop">
      <input
        className="tag-search"
        autoFocus
        placeholder="Find a card…"
        aria-label="Find a card"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {shown.length === 0 && (
        <p className="dep-none">{options.length ? 'No cards match.' : 'No other cards on this board yet.'}</p>
      )}
      {shown.map((o) => {
        const on = selected.includes(o.id)
        return (
          <button
            key={o.id}
            type="button"
            className={'tag-row dep-row' + (on ? ' sel' : '')}
            aria-pressed={on}
            onClick={() => onToggle(o.id)}
          >
            <span className="dep-row-name">{o.name}</span>
            <span className="dep-row-col">{o.column}</span>
            {on && <span className="tag-check">✓</span>}
          </button>
        )
      })}
    </div>
  )
}

/** The cards this one waits for, as chips; ids of cards since deleted are dropped on read. */
function DependsField({ listId, loc, block, def }: { listId: string; loc: Loc; block: Block; def: CardFieldDef }) {
  const updateBlock = useStore((s) => s.updateBlock)
  const columns = useStore((s) => s.data.lists.find((l) => l.id === listId)?.columns)
  const [open, setOpen] = useState(false)
  const names = new Map(
    (columns ?? []).flatMap((c) => c.blocks.map((b) => [b.id, plainText(b.text) || 'Untitled card'] as const)),
  )
  const ids = (block.fields?.[def.id] ?? '').split(',').filter((id) => id !== block.id && names.has(id))

  const toggle = (id: string) => {
    const next = ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]
    updateBlock(loc, block.id, { fields: { ...block.fields, [def.id]: next.join(',') } })
  }

  return (
    <div className="card-field tags-field">
      <FieldIcon type="depends" />
      <button className="deps-value" title={def.name} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {ids.length > 0 ? (
          ids.map((id) => (
            <span key={id} className="dep-chip">
              {names.get(id)}
            </span>
          ))
        ) : (
          <span className="cf-placeholder">{def.name}</span>
        )}
      </button>
      {open && (
        <CardPicker listId={listId} selfId={block.id} selected={ids} onToggle={toggle} onClose={() => setOpen(false)} />
      )}
    </div>
  )
}

/** The property rows under a card's title, driven by the board's card template. */
function CardFields({
  listId,
  loc,
  block,
  defs,
  tags,
}: {
  listId: string
  loc: Loc
  block: Block
  defs: CardFieldDef[]
  tags: BoardTag[]
}) {
  const updateBlock = useStore((s) => s.updateBlock)
  const setField = (id: string, value: string) =>
    updateBlock(loc, block.id, { fields: { ...block.fields, [id]: value } })

  return (
    <div className="card-fields">
      {defs.map((def) => {
        const value = block.fields?.[def.id] ?? ''
        if (def.type === 'tags') {
          return <TagsField key={def.id} listId={listId} loc={loc} block={block} def={def} tags={tags} />
        }
        if (def.type === 'date') {
          return (
            <label key={def.id} className="card-field" title={def.name}>
              <FieldIcon type="date" />
              <DueField loc={loc} block={block} def={def} />
            </label>
          )
        }
        if (def.type === 'estimate') {
          return (
            <label key={def.id} className="card-field" title={def.name}>
              <FieldIcon type="estimate" />
              <EstimateField loc={loc} block={block} def={def} />
            </label>
          )
        }
        if (def.type === 'depends') {
          return <DependsField key={def.id} listId={listId} loc={loc} block={block} def={def} />
        }
        if (def.type === 'text') {
          // Prose wraps and grows: a description is not a one-line box.
          return (
            <label key={def.id} className="card-field card-field-text" title={def.name}>
              <FieldIcon type="text" />
              <textarea
                ref={autosize}
                className="cf-input cf-text"
                rows={1}
                placeholder={def.name}
                value={value}
                onChange={(e) => {
                  setField(def.id, e.target.value)
                  autosize(e.currentTarget)
                }}
              />
            </label>
          )
        }
        return (
          <label key={def.id} className="card-field" title={def.name}>
            <FieldIcon type={def.type} />
            {def.type === 'person' && value.trim() && (
              <span className="avatar" style={{ background: `hsl(${hueOf(value)} 45% 45%)` }}>
                {value.trim()[0].toUpperCase()}
              </span>
            )}
            <input
              className="cf-input"
              placeholder={def.name}
              value={value}
              onChange={(e) => setField(def.id, e.target.value)}
            />
          </label>
        )
      })}
    </div>
  )
}

/** Editable card template: the fields every card on this board shows. */
function CardTemplate({ list }: { list: List }) {
  const addCardField = useStore((s) => s.addCardField)
  const renameCardField = useStore((s) => s.renameCardField)
  const deleteCardField = useStore((s) => s.deleteCardField)
  const defs = list.cardFields ?? []

  return (
    <article className="entry-card template card-template">
      <header className="entry-head">
        <span className="entry-weekday">Card template</span>
      </header>
      <p className="day-hint">Every card shows these fields.</p>
      {defs.map((f) => (
        <div key={f.id} className="tmpl-field">
          <FieldIcon type={f.type} />
          <input
            className="tmpl-name"
            value={f.name}
            aria-label="Field name"
            onChange={(e) => renameCardField(list.id, f.id, e.target.value)}
            onKeyDown={(e) => isEnter(e) && e.currentTarget.blur()}
          />
          <span className="tmpl-type">{f.type}</span>
          <button className="remove" aria-label="Delete field" onClick={() => deleteCardField(list.id, f.id)}>
            ×
          </button>
        </div>
      ))}
      <div className="tmpl-add">
        <button className="kind-chip" onClick={() => addCardField(list.id, 'text')}>+ Text</button>
        <button className="kind-chip" onClick={() => addCardField(list.id, 'date')}>+ Date</button>
        <button className="kind-chip" onClick={() => addCardField(list.id, 'person')}>+ Person</button>
        <button className="kind-chip" onClick={() => addCardField(list.id, 'tags')}>+ Tags</button>
        <button className="kind-chip" onClick={() => addCardField(list.id, 'estimate')}>+ Estimate</button>
        <button className="kind-chip" onClick={() => addCardField(list.id, 'depends')}>+ Depends on</button>
      </div>
    </article>
  )
}

/** A card by id, with the column it sits in. */
function findCard(list: List, id: string): { block: Block; column: BoardColumn } | undefined {
  for (const column of list.columns ?? []) {
    const block = column.blocks.find((b) => b.id === id)
    if (block) return { block, column }
  }
  return undefined
}

/**
 * A card opened into a window of its own: its text as a title, its fields, and room underneath for
 * anything else as blocks (notes, links, a checklist), plus the columns to move it between. The
 * notes are the card's own nested blocks, so they travel with it.
 */
function CardModal({ list, id, onClose }: { list: List; id: string; onClose(): void }) {
  const updateBlock = useStore((s) => s.updateBlock)
  const moveMany = useStore((s) => s.moveMany)
  const bodyRef = useRef<HTMLDivElement>(null)
  const found = findCard(list, id)

  // Escape closes the window, unless a picker inside it is what should close.
  const noPickerOpen = () => !document.querySelector('.card-modal .tag-pop, .card-modal .dep-pop, .card-modal .date-pop')

  // Open straight into writing: the caret lands on the notes' new line.
  const focusNotes = () => bodyRef.current?.querySelector<HTMLInputElement>('.idea-notes .add-input')?.focus()
  useEffect(() => {
    focusNotes()
  }, [id])

  if (!found) return null
  const { block, column } = found
  const loc: Loc = { kind: 'column', listId: list.id, columnId: column.id }
  const children = block.children ?? []
  const defs = list.cardFields ?? []
  const columns = list.columns ?? []

  return createPortal(
    <Modal className="modal-overlay idea-overlay" label="Card" onClose={onClose} canDismiss={noPickerOpen} press="mousedown">
      <div className="modal idea-modal card-modal">
        <header className="idea-head">
          <span className="eyebrow">
            {list.name} · {column.name}
          </span>
          <button className="remove idea-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="idea-body" ref={bodyRef}>
          <TitleEditor
            html={block.text}
            label="Card"
            placeholder="Untitled card"
            onChange={(html) => updateBlock(loc, block.id, { text: html })}
            onEnter={focusNotes}
          />
          {defs.length > 0 && <CardFields listId={list.id} loc={loc} block={block} defs={defs} tags={list.tags ?? []} />}
          <section className="idea-notes">
            <h3 className="social-title">Notes</h3>
            <ul className="todos">
              {children.map((c) => (
                <BlockItem key={c.id} block={c} siblings={children} loc={loc} parentId={block.id} />
              ))}
            </ul>
            <AddBlock
              loc={loc}
              parentId={block.id}
              defaultType="text"
              placeholder={children.length ? '+ Add a line' : 'Anything else: notes, links, a checklist…'}
            />
          </section>
        </div>
        {columns.length > 1 && (
          <footer className="idea-foot">
            <span className="idea-foot-label">Move to</span>
            <div className="col-picks" role="group" aria-label="Columns">
              {columns.map((c) => (
                <button
                  key={c.id}
                  className={'col-pick' + (c.id === column.id ? ' sel' : '')}
                  aria-pressed={c.id === column.id}
                  onClick={() => {
                    if (c.id !== column.id) moveMany([{ id: block.id, loc }], { kind: 'column', listId: list.id, columnId: c.id })
                  }}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </footer>
        )}
      </div>
    </Modal>,
    document.body,
  )
}

/** The way into a card's window, with the count of notes it holds. */
function CardOpen({ block, onOpen }: { block: Block; onOpen(): void }) {
  const n = block.children?.length ?? 0
  return (
    <div className="card-foot">
      <button
        className={'post-open card-open' + (n ? ' has-notes' : '')}
        title="Open the card for notes and more (⌘↩)"
        aria-label="Open card"
        onClick={onOpen}
      >
        {n > 0 && (
          <span className="post-notes">
            {n} {n === 1 ? 'note' : 'notes'}
          </span>
        )}
        <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9.5 2.5h4v4M13.5 2.5 8.5 7.5M6.5 13.5h-4v-4M2.5 13.5l5-5" />
        </svg>
      </button>
    </div>
  )
}

function Column({ list, column, color, onOpen }: { list: List; column: BoardColumn; color: string; onOpen(id: string): void }) {
  const renameColumn = useStore((s) => s.renameColumn)
  const deleteColumn = useStore((s) => s.deleteColumn)
  const loc: Loc = { kind: 'column', listId: list.id, columnId: column.id }
  const { over, slot, dropProps } = useTodoDrop(loc)
  const defs = list.cardFields ?? []

  return (
    <section className={'board-col' + (over ? ' drag-over' : '')} {...dropProps}>
      <header className="board-col-head">
        <span className="col-dot" style={{ background: color }} />
        <input
          className="col-name"
          value={column.name}
          aria-label="Column name"
          onChange={(e) => renameColumn(list.id, column.id, e.target.value)}
          onKeyDown={(e) => isEnter(e) && e.currentTarget.blur()}
        />
        <span className="col-count">{column.blocks.length}</span>
        <button
          className="remove col-remove"
          aria-label="Delete column"
          onClick={() => {
            if (
              column.blocks.length === 0 ||
              confirm(`Delete “${column.name}” and its ${column.blocks.length} cards?`)
            ) {
              deleteColumn(list.id, column.id)
            }
          }}
        >
          ×
        </button>
      </header>
      <ul className="todos board-cards">
        {column.blocks.map((b) => (
          <BlockItem
            key={b.id}
            block={b}
            siblings={column.blocks}
            loc={loc}
            hideChildren
            footer={
              <>
                {defs.length > 0 && <CardFields listId={list.id} loc={loc} block={b} defs={defs} tags={list.tags ?? []} />}
                <CardOpen block={b} onOpen={() => onOpen(b.id)} />
              </>
            }
          />
        ))}
      </ul>
      <AddBlock loc={loc} defaultType="text" placeholder="+ New card" />
      <DropLine slot={slot} />
    </section>
  )
}

export function BoardBody({ list }: { list: List }) {
  const addColumn = useStore((s) => s.addColumn)
  const [showTemplate, setShowTemplate] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const columns = list.columns ?? []

  // ⌘↩ / Ctrl+Enter on a card opens it, the same as its expand button.
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!(e.metaKey || e.ctrlKey) || e.key !== 'Enter') return
    const li = (e.target as HTMLElement).closest<HTMLElement>('.block[data-ref]')
    if (!li?.dataset.ref) return
    const ref = JSON.parse(li.dataset.ref) as { id: string; parentId?: string }
    if (ref.parentId) return
    e.preventDefault()
    setOpenId(ref.id)
  }

  return (
    <div className="board-wrap" onKeyDown={onKeyDown}>
      <div className="journal-bar">
        <button className="ghost-btn subtle" onClick={() => setShowTemplate((o) => !o)}>
          {showTemplate ? 'Hide card template' : 'Edit card template'}
        </button>
      </div>
      {showTemplate && <CardTemplate list={list} />}
      <div className="board">
        {columns.map((c, i) => (
          <Column key={c.id} list={list} column={c} color={COLUMN_COLORS[i % COLUMN_COLORS.length]} onOpen={setOpenId} />
        ))}
        <button className="board-add-col" onClick={() => addColumn(list.id, 'New column')}>
          + Add column
        </button>
      </div>
      {openId && <CardModal list={list} id={openId} onClose={() => setOpenId(null)} />}
    </div>
  )
}
