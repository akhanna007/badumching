import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Block, BoardTag, List } from '../types'
import { PLATFORMS_FIELD, STATUS_FIELD, useStore, type Loc } from '../store'
import { dayDate, parseISODate, toISODate, weekStart } from '../week'
import { AddBlock, BlockItem } from './BlockItem'
import { DropLine, useTodoDrop } from './TodoSection'
import { TagPicker, tagChipStyle } from './BoardView'

type Status = 'draft' | 'scheduled' | 'posted'

const NEXT_STATUS: Record<Status, Status> = { draft: 'scheduled', scheduled: 'posted', posted: 'draft' }
const STATUS_LABEL: Record<Status, string> = { draft: 'Draft', scheduled: 'Scheduled', posted: 'Posted' }
const NONE: Block[] = []

const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

const platformIds = (b: Block) => (b.fields?.[PLATFORMS_FIELD] ?? '').split(',').filter(Boolean)

const statusOf = (b: Block): Status => {
  const s = b.fields?.[STATUS_FIELD]
  return s === 'scheduled' || s === 'posted' ? s : 'draft'
}

const fmtLong = (iso: string) =>
  parseISODate(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })

/** An idea or post by id, wherever it sits on the page, with the place it lives in. */
function findPost(list: List, id: string): { block: Block; loc: Loc } | undefined {
  const idea = list.items.find((b) => b.id === id)
  if (idea) return { block: idea, loc: { kind: 'list', listId: list.id } }
  for (const [date, posts] of Object.entries(list.schedule ?? {})) {
    const post = posts.find((b) => b.id === id)
    if (post) return { block: post, loc: { kind: 'schedule', listId: list.id, date } }
  }
  return undefined
}

/** The platforms an idea or post is headed for, and (for posts) where it stands. */
function PostMeta({
  listId,
  loc,
  block,
  tags,
  withStatus = false,
  onOpen,
}: {
  listId: string
  loc: Loc
  block: Block
  tags: BoardTag[]
  withStatus?: boolean
  /** Opens the idea in its own window for deeper work; shown with the count of notes it holds. */
  onOpen?: () => void
}) {
  const updateBlock = useStore((s) => s.updateBlock)
  const [open, setOpen] = useState(false)
  const ids = platformIds(block)
  const chosen = ids.map((id) => tags.find((t) => t.id === id)).filter(Boolean) as BoardTag[]
  const setField = (key: string, value: string) =>
    updateBlock(loc, block.id, { fields: { ...block.fields, [key]: value } })
  const toggle = (tagId: string) => {
    const next = ids.includes(tagId) ? ids.filter((i) => i !== tagId) : [...ids, tagId]
    setField(PLATFORMS_FIELD, next.join(','))
  }
  const status = statusOf(block)

  return (
    <div className="post-meta tags-field">
      <button className="tags-value post-tags" title="Platforms" onClick={() => setOpen((o) => !o)}>
        {chosen.length > 0 ? (
          chosen.map((t) => (
            <span key={t.id} className="tag-chip" style={tagChipStyle(t.color)}>
              {t.name}
            </span>
          ))
        ) : (
          <span className="cf-placeholder">+ Platform</span>
        )}
      </button>
      {withStatus && (
        <button
          className={'post-status ' + status}
          title="Change status"
          onClick={() => setField(STATUS_FIELD, NEXT_STATUS[status])}
        >
          <span className="post-status-dot" aria-hidden="true" />
          {STATUS_LABEL[status]}
        </button>
      )}
      {onOpen && (
        <button
          className={'post-open' + (block.children?.length ? ' has-notes' : '')}
          title="Open to think it through (⌘↩) · drag the card to a day to schedule it"
          aria-label="Open"
          onClick={onOpen}
        >
          {block.children?.length ? (
            <span className="post-notes">
              {block.children.length} {block.children.length === 1 ? 'note' : 'notes'}
            </span>
          ) : null}
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9.5 2.5h4v4M13.5 2.5 8.5 7.5M6.5 13.5h-4v-4M2.5 13.5l5-5" />
          </svg>
        </button>
      )}
      {open && (
        <TagPicker listId={listId} selected={ids} onToggle={toggle} onClose={() => setOpen(false)} withTargets />
      )}
    </div>
  )
}

/** The idea's text, large, editable in place. Enter moves on to the notes. */
function TitleEditor({ html, onChange, onEnter }: { html: string; onChange(html: string): void; onEnter(): void }) {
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
      aria-label="Idea"
      data-placeholder="Untitled idea"
      onInput={(e) => onChange(e.currentTarget.innerHTML)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onEnter()
        }
      }}
      onPaste={(e) => {
        e.preventDefault()
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
      }}
    />
  )
}

/**
 * Idea mode: one idea (or post) opened into a window of its own — its text as a title, platforms and
 * status, room underneath to think it through in blocks, and the week's days to schedule it onto.
 * The notes are the block's own nested blocks, so they travel with it when it moves to a day.
 */
function IdeaModal({ list, id, week, onClose }: { list: List; id: string; week: string; onClose(): void }) {
  const moveBlock = useStore((s) => s.moveBlock)
  const updateBlock = useStore((s) => s.updateBlock)
  const bodyRef = useRef<HTMLDivElement>(null)
  const found = findPost(list, id)

  // Escape closes the window, unless a picker inside it is what should close.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.idea-modal .tag-pop')) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // Open straight into writing: the caret lands on the notes' new line.
  const focusNotes = () => bodyRef.current?.querySelector<HTMLInputElement>('.add-input')?.focus()
  useEffect(() => {
    focusNotes()
  }, [id])

  if (!found) return null
  const { block, loc } = found
  const tags = list.tags ?? []
  const children = block.children ?? []
  const scheduledDate = loc.kind === 'schedule' ? loc.date : undefined
  const todayISO = toISODate(new Date())
  const days = Array.from({ length: 7 }, (_, i) => dayDate(week, i))

  const schedule = (date: string) => {
    if (date !== scheduledDate) moveBlock(loc, block.id, { kind: 'schedule', listId: list.id, date })
  }

  return createPortal(
    <div className="modal-overlay idea-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal idea-modal" role="dialog" aria-modal="true" aria-label={scheduledDate ? 'Post' : 'Idea'}>
        <header className="idea-head">
          <span className="eyebrow">{scheduledDate ? `Post · ${fmtLong(scheduledDate)}` : 'Idea'}</span>
          <button className="remove idea-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="idea-body" ref={bodyRef}>
          <TitleEditor
            html={block.text}
            onChange={(html) => updateBlock(loc, block.id, { text: html })}
            onEnter={focusNotes}
          />
          <PostMeta listId={list.id} loc={loc} block={block} tags={tags} withStatus={!!scheduledDate} />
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
              placeholder={children.length ? '+ Add a line' : 'Think it through: the angle, the hook, a draft, links…'}
            />
          </section>
        </div>
        <footer className="idea-foot">
          <span className="idea-foot-label">{scheduledDate ? 'Move to' : 'Schedule for'}</span>
          <div className="idea-days" role="group" aria-label="Days this week">
            {days.map((d) => {
              const iso = toISODate(d)
              return (
                <button
                  key={iso}
                  className={'idea-day' + (iso === scheduledDate ? ' sel' : '') + (iso === todayISO ? ' today' : '')}
                  aria-pressed={iso === scheduledDate}
                  onClick={() => schedule(iso)}
                >
                  {d.toLocaleDateString(undefined, { weekday: 'short' })}
                  <b>{d.getDate()}</b>
                </button>
              )
            })}
          </div>
          <input
            type="date"
            className="idea-date"
            aria-label="Another date"
            value={scheduledDate ?? ''}
            onChange={(e) => e.target.value && schedule(e.target.value)}
          />
          {scheduledDate && (
            <button
              className="ghost-btn subtle idea-unschedule"
              onClick={() => moveBlock(loc, block.id, { kind: 'list', listId: list.id })}
            >
              Back to ideas
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  )
}

/** One day of the week: its posts as cards, a drop target for ideas and other days' posts. */
function DayCell({
  listId,
  day,
  today,
  weekend,
  tags,
  onOpen,
}: {
  listId: string
  day: Date
  today: boolean
  weekend: boolean
  tags: BoardTag[]
  onOpen(id: string): void
}) {
  const date = toISODate(day)
  const loc: Loc = { kind: 'schedule', listId, date }
  const posts = useStore((s) => s.data.lists.find((l) => l.id === listId)?.schedule?.[date]) ?? NONE
  const { over, slot, dropProps } = useTodoDrop(loc)

  return (
    <div
      className={'social-day' + (today ? ' today' : '') + (weekend ? ' weekend' : '') + (over ? ' drag-over' : '')}
      {...dropProps}
    >
      <div className="social-day-head">
        <span className="social-day-name">{day.toLocaleDateString(undefined, { weekday: 'short' })}</span>
        <span className="social-day-num">{day.getDate()}</span>
      </div>
      <div
        className="social-day-body"
        onClick={(e) => {
          // Click anywhere empty in the day → start a post.
          const target = e.target as HTMLElement
          if (target.closest('.block, button, input, [contenteditable="true"]')) return
          e.currentTarget.querySelector<HTMLInputElement>('.add-input')?.focus()
        }}
      >
        <ul className="todos social-posts">
          {posts.map((b) => (
            <BlockItem
              key={b.id}
              block={b}
              siblings={posts}
              loc={loc}
              hideChildren
              grabAnywhere
              footer={
                <PostMeta listId={listId} loc={loc} block={b} tags={tags} withStatus onOpen={() => onOpen(b.id)} />
              }
            />
          ))}
        </ul>
        <AddBlock loc={loc} defaultType="bullet" placeholder="+ Post" />
      </div>
      <DropLine slot={slot} />
    </div>
  )
}

/** Ideas up top, then one week of posts by day, each tagged with its platforms. */
export function SocialBody({ list }: { list: List }) {
  const [week, setWeek] = useState(() => weekStart())
  const [openId, setOpenId] = useState<string | null>(null)
  const tags = list.tags ?? []

  // ⌘↩ / Ctrl+Enter on an idea or post opens it, the same as its expand button.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.metaKey || e.ctrlKey) || e.key !== 'Enter') return
    const li = (e.target as HTMLElement).closest<HTMLElement>('.block[data-ref]')
    if (!li?.dataset.ref) return
    const ref = JSON.parse(li.dataset.ref) as { id: string; parentId?: string }
    if (ref.parentId) return
    e.preventDefault()
    setOpenId(ref.id)
  }
  const ideasLoc: Loc = { kind: 'list', listId: list.id }
  const todayISO = toISODate(new Date())
  const days = Array.from({ length: 7 }, (_, i) => dayDate(week, i))
  const thisWeek = weekStart()

  // Committed posts this week per platform, against each platform's weekly target.
  const counts = new Map<string, number>()
  for (const d of days) {
    for (const b of list.schedule?.[toISODate(d)] ?? []) {
      if (statusOf(b) === 'draft') continue
      for (const id of platformIds(b)) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  const tally = tags
    .map((t) => `${t.name} ${counts.get(t.id) ?? 0}${t.target ? ` of ${t.target}` : ''}`)
    .join(' · ')

  const shift = (n: number) => setWeek(toISODate(dayDate(week, n)))

  return (
    <div className="social" onKeyDown={onKeyDown}>
      <section className="social-ideas">
        <h3 className="social-title">Ideas</h3>
        <ul className="todos">
          {list.items.map((b) => (
            <BlockItem
              key={b.id}
              block={b}
              siblings={list.items}
              loc={ideasLoc}
              hideChildren
              grabAnywhere
              footer={
                <PostMeta listId={list.id} loc={ideasLoc} block={b} tags={tags} onOpen={() => setOpenId(b.id)} />
              }
            />
          ))}
        </ul>
        <AddBlock loc={ideasLoc} defaultType="bullet" placeholder="+ Add an idea" />
      </section>

      <section className="social-week">
        <div className="social-week-bar">
          <button className="week-nav" aria-label="Previous week" onClick={() => shift(-7)}>
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 3.5 5.5 8l4.5 4.5" />
            </svg>
          </button>
          <span className="social-range">
            {fmt(days[0])} – {fmt(days[6])}
          </span>
          <button className="week-nav" aria-label="Next week" onClick={() => shift(7)}>
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 3.5 10.5 8 6 12.5" />
            </svg>
          </button>
          {week !== thisWeek && (
            <button className="ghost-btn subtle social-today" onClick={() => setWeek(thisWeek)}>
              This week
            </button>
          )}
          {tally && <span className="social-tally">{tally}</span>}
        </div>
        <div className="social-grid">
          {days.map((d, i) => (
            <DayCell
              key={toISODate(d)}
              listId={list.id}
              day={d}
              today={toISODate(d) === todayISO}
              weekend={i >= 5}
              tags={tags}
              onOpen={setOpenId}
            />
          ))}
        </div>
      </section>
      {openId && <IdeaModal list={list} id={openId} week={week} onClose={() => setOpenId(null)} />}
    </div>
  )
}
