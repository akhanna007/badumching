import { useState } from 'react'
import type { Block, BoardTag, List } from '../types'
import { PLATFORMS_FIELD, STATUS_FIELD, useStore, type Loc } from '../store'
import { dayDate, toISODate, weekStart } from '../week'
import { AddBlock, BlockItem } from './BlockItem'
import { useTodoDrop } from './TodoSection'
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

/** The platforms an idea or post is headed for, and (for posts) where it stands. */
function PostMeta({
  listId,
  loc,
  block,
  tags,
  withStatus = false,
}: {
  listId: string
  loc: Loc
  block: Block
  tags: BoardTag[]
  withStatus?: boolean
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
      {open && (
        <TagPicker listId={listId} selected={ids} onToggle={toggle} onClose={() => setOpen(false)} withTargets />
      )}
    </div>
  )
}

/** One day of the week: its posts as cards, a drop target for ideas and other days' posts. */
function DayCell({
  listId,
  day,
  today,
  weekend,
  tags,
}: {
  listId: string
  day: Date
  today: boolean
  weekend: boolean
  tags: BoardTag[]
}) {
  const date = toISODate(day)
  const loc: Loc = { kind: 'schedule', listId, date }
  const posts = useStore((s) => s.data.lists.find((l) => l.id === listId)?.schedule?.[date]) ?? NONE
  const { over, dropProps } = useTodoDrop(loc)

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
              footer={<PostMeta listId={listId} loc={loc} block={b} tags={tags} withStatus />}
            />
          ))}
        </ul>
        <AddBlock loc={loc} defaultType="bullet" placeholder="+ Post" />
      </div>
    </div>
  )
}

/** Ideas up top, then one week of posts by day, each tagged with its platforms. */
export function SocialBody({ list }: { list: List }) {
  const [week, setWeek] = useState(() => weekStart())
  const tags = list.tags ?? []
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
    <div className="social">
      <section className="social-ideas">
        <h3 className="social-title">Ideas</h3>
        <ul className="todos">
          {list.items.map((b) => (
            <BlockItem
              key={b.id}
              block={b}
              siblings={list.items}
              loc={ideasLoc}
              footer={<PostMeta listId={list.id} loc={ideasLoc} block={b} tags={tags} />}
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
            />
          ))}
        </div>
      </section>
    </div>
  )
}
