import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Block, BoardTag, List } from '../types'
import { useStore, type BlockRef, type Loc } from '../store'
import { dayDate, parseISODate, toISODate, weekStart } from '../week'
import { multilineText, plainText } from '../text'
import { asOneBlock } from '../paste'
import { AddBlock, BlockItem } from './BlockItem'
import { DropLine, useTodoDrop } from './TodoSection'
import { TagPicker, tagChipStyle } from './BoardView'
import { useDismiss } from './dismiss'
import {
  PLATFORMS_FIELD,
  STAGE_LABEL,
  STATUS_FIELD,
  laneBlocks,
  nextDayWithRoom,
  nextStage,
  platformIds,
  scheduled,
  stageOf,
  stateOf,
  asking,
  awaiting,
  stageBehind,
  weekTally,
  withStage,
  type Placed,
  type PostState,
  type Stage,
} from '../social'

type ScheduleLoc = Extract<Loc, { kind: 'schedule' }>

const NONE: Block[] = []
/** The month ahead: this week and the four after it. */
const WEEKS_AHEAD = 5

const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
/** "Wed, Sep 23": a day named well enough to pick from a list. */
const fmtDay = (iso: string) => parseISODate(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
const fmtLong = (iso: string) =>
  parseISODate(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
const todayISO = () => toISODate(new Date())

/** "Sep 21 – 27" inside one month, "Sep 28 – Oct 4" across two. */
function rangeLabel(start: string, days: number): string {
  const a = parseISODate(start)
  const b = dayDate(start, days - 1)
  return a.getMonth() === b.getMonth() ? `${fmt(a)} – ${b.getDate()}` : `${fmt(a)} – ${fmt(b)}`
}

/** An idea or post by id, wherever it sits on the page. */
function findPost(list: List, id: string): Placed | undefined {
  const idea = list.items.find((b) => b.id === id)
  if (idea) return { block: idea, loc: { kind: 'list', listId: list.id } }
  return scheduled(list).find((p) => p.block.id === id)
}

/**
 * Keeps a block at the stage it already reads as when it moves between a lane and a day: older
 * data carries no stage, and a bare idea dropped on a day would otherwise read as a draft there.
 */
const keepStage = (b: Block, ref: BlockRef): Partial<Block> => withStage(b, stageOf(b, ref.loc.kind === 'schedule'))

const svg = { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

const IconOpen = () => (
  <svg {...svg} width="12" height="12" aria-hidden="true">
    <path d="M9.5 2.5h4v4M13.5 2.5 8.5 7.5M6.5 13.5h-4v-4M2.5 13.5l5-5" />
  </svg>
)
const IconCheck = () => (
  <svg {...svg} strokeWidth={1.8} width="12" height="12" aria-hidden="true">
    <path d="M3 8.5l3 3 7-7" />
  </svg>
)
const IconAgain = () => (
  <svg {...svg} width="12" height="12" aria-hidden="true">
    <path d="M13 8a5 5 0 1 1-1.6-3.7M13 3v3.3h-3.3" />
  </svg>
)
const IconDay = () => (
  <svg {...svg} width="10" height="10" aria-hidden="true">
    <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
    <path d="M2.5 7h11" />
  </svg>
)
const IconChevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg {...svg} width="12" height="12" aria-hidden="true">
    <path d={dir === 'left' ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'} />
  </svg>
)

/** The choices for a post that did not go out: the near days, the next day with room, any date, or a lane. */
function ReschedulePop({ list, loc, block, onClose }: { list: List; loc: ScheduleLoc; block: Block; onClose(): void }) {
  const moveMany = useStore((s) => s.moveMany)
  const today = todayISO()
  const tomorrow = toISODate(dayDate(today, 1))
  const room = nextDayWithRoom(list, block, today, today)
  const me: BlockRef = { id: block.id, loc }
  const moveTo = (date: string) => {
    moveMany([me], { kind: 'schedule', listId: list.id, date }, undefined, undefined, keepStage)
    onClose()
  }
  const toLane = (stage: 'idea' | 'draft') => {
    moveMany([me], { kind: 'list', listId: list.id }, undefined, undefined, (b) => withStage(b, stage))
    onClose()
  }
  const options = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: tomorrow },
    ...(room !== today && room !== tomorrow ? [{ label: 'Next day with room', date: room }] : []),
  ]
  return (
    <div className="resched-pop" role="menu" aria-label="Move to">
      <div className="pop-head">Move to</div>
      {options.map((o) => (
        <button key={o.date} className="pop-item" role="menuitem" onClick={() => moveTo(o.date)}>
          <span>{o.label}</span>
          <span className="when">{fmtDay(o.date)}</span>
        </button>
      ))}
      <label className="pop-item pop-date">
        <span>Pick a date…</span>
        <input type="date" className="idea-date" aria-label="Another date" min={today} onChange={(e) => e.target.value && moveTo(e.target.value)} />
      </label>
      <hr className="pop-rule" />
      <button className="pop-item" role="menuitem" onClick={() => toLane('draft')}>
        Back to Drafts
      </button>
      <button className="pop-item" role="menuitem" onClick={() => toLane('idea')}>
        Back to Ideas
      </button>
    </div>
  )
}

/**
 * The platforms an idea or post is headed for, where it stands, and (in a lane) the day it is pencilled
 * onto. A scheduled post whose day has passed asks whether it went out instead of showing a status.
 */
function PostMeta({
  list,
  loc,
  block,
  withStage: showStage = false,
  showDay = false,
  onOpen,
}: {
  list: List
  loc: Loc
  block: Block
  /** Show the stage as a button that steps it along; the lanes leave it out, the lane says it. */
  withStage?: boolean
  /** In a lane: the day this block sits on, if any. */
  showDay?: boolean
  /** Opens the idea in its own window for deeper work; shown with the count of notes it holds. */
  onOpen?: () => void
}) {
  const updateBlock = useStore((s) => s.updateBlock)
  const [open, setOpen] = useState(false)
  const [resched, setResched] = useState(false)
  const askRef = useRef<HTMLDivElement>(null)
  useDismiss(askRef, resched, () => setResched(false))
  const tags = list.tags ?? []
  const ids = platformIds(block)
  const chosen = ids.map((id) => tags.find((t) => t.id === id)).filter(Boolean) as BoardTag[]
  const onCalendar = loc.kind === 'schedule'
  const state: PostState = loc.kind === 'schedule' ? stateOf(block, loc.date, todayISO()) : stageOf(block, false)
  const stage: Stage = stageBehind(state)
  const setFields = (patch: Record<string, string>) => updateBlock(loc, block.id, { fields: { ...block.fields, ...patch } })
  const toggle = (tagId: string) => {
    const next = ids.includes(tagId) ? ids.filter((i) => i !== tagId) : [...ids, tagId]
    setFields({ [PLATFORMS_FIELD]: next.join(',') })
  }

  return (
    <>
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
        {showStage && !asking(state) && (
          <button
            className={'post-status ' + state}
            title={onCalendar ? 'Change status' : 'Idea or draft'}
            onClick={() => setFields({ [STATUS_FIELD]: nextStage(stage, onCalendar) })}
          >
            <span className="post-status-dot" aria-hidden="true" />
            {STAGE_LABEL[stage]}
          </button>
        )}
        {showDay && loc.kind === 'schedule' && (
          <span
            className={'post-day' + (state === 'lapsed' ? ' past' : '')}
            title={state === 'lapsed' ? `Pencilled onto ${fmtLong(loc.date)}, which has passed: did it go out?` : `Pencilled onto ${fmtLong(loc.date)}`}
          >
            <IconDay />
            {fmt(parseISODate(loc.date))}
          </span>
        )}
        {onOpen && (
          <button
            className={'post-open' + (block.children?.length ? ' has-notes' : '')}
            title="Open to think it through (⌘↩) · drag the card to a day, or between the lanes"
            aria-label="Open"
            onClick={onOpen}
          >
            {block.children?.length ? (
              <span className="post-notes">
                {block.children.length} {block.children.length === 1 ? 'note' : 'notes'}
              </span>
            ) : null}
            <IconOpen />
          </button>
        )}
        {open && (
          <TagPicker listId={list.id} selected={ids} onToggle={toggle} onClose={() => setOpen(false)} withTargets />
        )}
      </div>
      {asking(state) && loc.kind === 'schedule' && (
        <div className="post-ask" ref={askRef}>
          <span className={'post-status ' + state} title={state === 'lapsed' ? 'Still a draft, and its day has passed' : 'Scheduled, and its day has passed'}>
            <span className="post-status-dot" aria-hidden="true" />
            {state === 'lapsed' ? 'Draft · did it go out?' : 'Did it go out?'}
          </span>
          <span className="post-acts">
            <button className="post-act ok" aria-label="Yes, mark as posted" title="Yes, it went out" onClick={() => setFields({ [STATUS_FIELD]: 'posted' })}>
              <IconCheck />
            </button>
            <button
              className="post-act"
              aria-label="No, move it"
              title="No, move it to another day or back to a lane"
              aria-expanded={resched}
              onClick={() => setResched((o) => !o)}
            >
              <IconAgain />
            </button>
          </span>
          {resched && <ReschedulePop list={list} loc={loc} block={block} onClose={() => setResched(false)} />}
        </div>
      )}
    </>
  )
}

/** The count of posts whose day passed without a yes, scheduled ones and lapsed drafts, opening onto a list to answer for each. */
function ConfirmPill({ list }: { list: List }) {
  const setFieldsMany = useStore((s) => s.setFieldsMany)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))
  const today = todayISO()
  const late = awaiting(list, today)
  useEffect(() => {
    if (!late.length) setOpen(false)
  }, [late.length])
  if (!late.length) return null

  const confirm = (refs: BlockRef[]) => setFieldsMany(refs, { [STATUS_FIELD]: 'posted' })
  return (
    <div className="confirm-wrap" ref={ref}>
      <button className="confirm-pill" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="status-ring" aria-hidden="true" />
        {late.length} to confirm
      </button>
      {open && (
        <div className="confirm-pop" role="dialog" aria-label="Posts still unconfirmed">
          <div className="pop-head">Did these go out?</div>
          {late.map((p) => (
            <div className="confirm-row" key={p.block.id}>
              <span className="when">{fmtDay(p.date ?? '')}</span>
              <span className="what">{plainText(p.block.text) || 'Untitled post'}</span>
              <span className="confirm-end">
                {stateOf(p.block, p.date ?? today, today) === 'lapsed' && (
                  <span className="confirm-note" title="Still a draft when its day passed">
                    draft
                  </span>
                )}
                <button className="post-act ok" aria-label="Yes, mark as posted" onClick={() => confirm([{ id: p.block.id, loc: p.loc }])}>
                  <IconCheck />
                </button>
              </span>
            </div>
          ))}
          <hr className="pop-rule" />
          <button
            className="confirm-all"
            onClick={() => {
              confirm(late.map((p) => ({ id: p.block.id, loc: p.loc })))
              setOpen(false)
            }}
          >
            {late.length === 1 ? 'Yes, mark it as posted' : late.length === 2 ? 'Yes, mark both as posted' : 'Yes, mark all as posted'}
          </button>
        </div>
      )}
    </div>
  )
}

/** The post as plain text to take elsewhere: its words, then each note on its own line. */
const postText = (block: Block): string =>
  [multilineText(block.text), ...(block.children ?? []).map((c) => multilineText(c.text))].filter(Boolean).join('\n\n')

/** Puts the post and its notes on the clipboard, for pasting into the platform it is going out on. */
function CopyPost({ block }: { block: Block }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      className="ghost-btn subtle idea-copy"
      title="Copy the post and its notes as text"
      onClick={() => {
        void navigator.clipboard.writeText(postText(block)).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        })
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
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
        // The post's own words: a paste of several lines stays one text with line breaks.
        e.preventDefault()
        const one = asOneBlock(e.clipboardData)
        if (one) document.execCommand('insertHTML', false, one)
      }}
    />
  )
}

/**
 * Idea mode: one idea (or post) opened into a window of its own — its text as a title, platforms and
 * stage, room underneath to think it through in blocks, and the week's days to put it on.
 * The notes are the block's own nested blocks, so they travel with it when it moves to a day.
 */
function IdeaModal({ list, id, week, onClose }: { list: List; id: string; week: string; onClose(): void }) {
  const moveMany = useStore((s) => s.moveMany)
  const updateBlock = useStore((s) => s.updateBlock)
  const bodyRef = useRef<HTMLDivElement>(null)
  const found = findPost(list, id)

  // Escape closes the window, unless a picker inside it is what should close.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.idea-modal .tag-pop, .idea-modal .resched-pop')) onClose()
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
  const { block, loc, date: scheduledDate } = found
  const children = block.children ?? []
  const today = todayISO()
  const days = Array.from({ length: 7 }, (_, i) => dayDate(week, i))
  const stage = stageOf(block, loc.kind === 'schedule')
  const me: BlockRef = { id: block.id, loc }

  const schedule = (date: string) => {
    if (date !== scheduledDate) moveMany([me], { kind: 'schedule', listId: list.id, date }, undefined, undefined, keepStage)
  }
  const unschedule = () => moveMany([me], { kind: 'list', listId: list.id }, undefined, undefined, (b) => withStage(b, stageOf(b, false)))

  return createPortal(
    <div className="modal-overlay idea-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal idea-modal" role="dialog" aria-modal="true" aria-label={scheduledDate ? 'Post' : 'Idea'}>
        <header className="idea-head">
          <span className="eyebrow">
            {STAGE_LABEL[stage]}
            {scheduledDate ? ` · ${fmtLong(scheduledDate)}` : ''}
          </span>
          <CopyPost block={block} />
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
          <PostMeta list={list} loc={loc} block={block} withStage />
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
          <span className="idea-foot-label">{scheduledDate ? 'Move to' : 'Put on'}</span>
          <div className="idea-days" role="group" aria-label="Days this week">
            {days.map((d) => {
              const iso = toISODate(d)
              return (
                <button
                  key={iso}
                  className={'idea-day' + (iso === scheduledDate ? ' sel' : '') + (iso === today ? ' today' : '')}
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
            <button className="ghost-btn subtle idea-unschedule" title="Back to the lanes, as an idea or a draft" onClick={unschedule}>
              Take off the calendar
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  )
}

/**
 * One lane: every idea (or draft) on the page, whether it sits here or on a day. Dropping a block here
 * makes it that stage and, if it came from a day, takes it off the calendar; its notes come along.
 */
function Lane({ list, stage, rows, onOpen, off }: { list: List; stage: 'idea' | 'draft'; rows: Placed[]; onOpen(id: string): void; off: boolean }) {
  const loc: Loc = { kind: 'list', listId: list.id }
  const { over, slot, dropProps } = useTodoDrop(loc, false, {
    patch: (b) => withStage(b, stage),
    // The rows shown are this stage's alone, so a slot between them maps back to the shared list.
    mapIndex: (i) => {
      const row = rows[i]
      return row && row.loc.kind === 'list' ? list.items.indexOf(row.block) : undefined
    },
  })
  const placed = rows.filter((r) => r.date).length
  const title = stage === 'idea' ? 'Ideas' : 'Drafts'

  return (
    <section className={'social-lane' + (over ? ' drag-over' : '') + (off ? ' off' : '')} aria-label={title} {...dropProps}>
      <header className="social-lane-head">
        <h3 className="social-title">{title}</h3>
        <span className="lane-count">{rows.length}</span>
        {placed > 0 && (
          <span className="lane-hint">
            {placed} pencilled onto {placed === 1 ? 'a day' : 'days'}
          </span>
        )}
      </header>
      <ul className="todos">
        {rows.map(({ block, loc: at, date }) => (
          <BlockItem
            key={block.id}
            block={block}
            siblings={date ? (list.schedule?.[date] ?? NONE) : list.items}
            loc={at}
            hideChildren
            grabAnywhere
            className="lane-row"
            footer={<PostMeta list={list} loc={at} block={block} showDay onOpen={() => onOpen(block.id)} />}
          />
        ))}
      </ul>
      <AddBlock
        loc={loc}
        defaultType="bullet"
        placeholder={stage === 'idea' ? '+ Add an idea' : '+ Add a draft'}
        extra={{ fields: { [STATUS_FIELD]: stage } }}
      />
      <DropLine slot={slot} />
    </section>
  )
}

/** One day: its posts as cards, a drop target for lane rows and other days' posts. */
function DayCell({ list, date, today, first, onOpen }: { list: List; date: string; today: string; first: boolean; onOpen(id: string): void }) {
  const loc: ScheduleLoc = { kind: 'schedule', listId: list.id, date }
  const posts = list.schedule?.[date] ?? NONE
  const { over, slot, dropProps } = useTodoDrop(loc, false, { patch: keepStage })
  const d = parseISODate(date)
  const past = date < today
  const weekend = d.getDay() === 0 || d.getDay() === 6
  const cls = [
    'social-day',
    date === today && 'today',
    past && 'past',
    weekend && 'weekend',
    first && 'first',
    !posts.length && 'empty',
    over && 'drag-over',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={cls} data-date={date} {...dropProps}>
      <div className="social-day-head">
        <span className="social-day-name">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
        <span className="social-day-num">{d.getDate()}</span>
        {d.getDate() === 1 && <span className="social-day-month">{d.toLocaleDateString(undefined, { month: 'long' })}</span>}
      </div>
      <div
        className="social-day-body"
        onClick={(e) => {
          // Click anywhere empty in the day → start a post.
          const target = e.target as HTMLElement
          if (target.closest('.block, button, input, label, [contenteditable="true"]')) return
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
              className={'post ' + stateOf(b, date, today)}
              footer={<PostMeta list={list} loc={loc} block={b} withStage onOpen={() => onOpen(b.id)} />}
            />
          ))}
        </ul>
        {/* Typed straight onto a day, a post is meant to go out; onto a past day, it already did. */}
        <AddBlock loc={loc} defaultType="bullet" placeholder="+ Post" extra={{ fields: { [STATUS_FIELD]: past ? 'posted' : 'scheduled' } }} />
      </div>
      <DropLine slot={slot} />
    </div>
  )
}

/** Seven days and, beside them, how the week stands against each platform's target. */
function WeekRow({ list, start, today, label, onOpen }: { list: List; start: string; today: string; label: string; onOpen(id: string): void }) {
  const tally = weekTally(list, start, today)
  const range = rangeLabel(start, 7)
  return (
    <div className="social-week">
      <div className="social-week-label">
        <h3 className="social-title">{label}</h3>
        {label !== range && <span className="social-week-range">{range}</span>}
      </div>
      {Array.from({ length: 7 }, (_, i) => {
        const date = toISODate(dayDate(start, i))
        return <DayCell key={date} list={list} date={date} today={today} first={i === 0} onOpen={onOpen} />
      })}
      <div className="social-gutter">
        {tally.map(({ tag, count, met }) => (
          <span
            key={tag.id}
            className="social-tally"
            title={`${tag.name}: ${count} scheduled or posted this week${tag.target ? `, aiming for ${tag.target}` : ''}`}
          >
            <i className={met ? 'met' : undefined} style={{ color: tag.color }} aria-hidden="true" />
            {tag.name} {count}
            {tag.target ? ` of ${tag.target}` : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

/**
 * Ideas and Drafts up top, the weeks ahead below. A block's stage and its day are independent: an
 * idea can be pencilled onto a day and still show in its lane, and a card dragged off the calendar
 * back into a lane keeps its notes.
 */
export function SocialBody({ list }: { list: List }) {
  const setCalendarView = useStore((s) => s.setCalendarView)
  const [week, setWeek] = useState(() => weekStart())
  const [openId, setOpenId] = useState<string | null>(null)
  // Phones show one lane at a time.
  const [laneTab, setLaneTab] = useState<'idea' | 'draft'>('idea')
  const view = list.calendar ?? 'month'
  const today = todayISO()
  const thisWeek = weekStart()
  const nextWeek = toISODate(dayDate(thisWeek, 7))
  const count = view === 'month' ? WEEKS_AHEAD : 1
  const starts = Array.from({ length: count }, (_, i) => toISODate(dayDate(week, i * 7)))
  const ideas = laneBlocks(list, 'idea')
  const drafts = laneBlocks(list, 'draft')
  const hasTargets = (list.tags ?? []).length > 0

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

  const shift = (n: number) => setWeek(toISODate(dayDate(week, n)))
  const weekLabel = (start: string) => (start === thisWeek ? 'This week' : start === nextWeek ? 'Next week' : rangeLabel(start, 7))

  return (
    <div className="social" onKeyDown={onKeyDown}>
      <div className="social-lane-tabs" role="tablist" aria-label="Ideas or drafts">
        <button role="tab" aria-selected={laneTab === 'idea'} onClick={() => setLaneTab('idea')}>
          Ideas <span className="lane-count">{ideas.length}</span>
        </button>
        <button role="tab" aria-selected={laneTab === 'draft'} onClick={() => setLaneTab('draft')}>
          Drafts <span className="lane-count">{drafts.length}</span>
        </button>
      </div>
      <div className="social-lanes">
        <Lane list={list} stage="idea" rows={ideas} onOpen={setOpenId} off={laneTab !== 'idea'} />
        <Lane list={list} stage="draft" rows={drafts} onOpen={setOpenId} off={laneTab !== 'draft'} />
      </div>

      <section className="social-cal" aria-label="Calendar">
        <div className="social-cal-bar">
          <button className="week-nav" aria-label="Previous week" onClick={() => shift(-7)}>
            <IconChevron dir="left" />
          </button>
          <span className="social-range">{rangeLabel(week, count * 7)}</span>
          <button className="week-nav" aria-label="Next week" onClick={() => shift(7)}>
            <IconChevron dir="right" />
          </button>
          {week !== thisWeek && (
            <button className="ghost-btn subtle social-today" onClick={() => setWeek(thisWeek)}>
              This week
            </button>
          )}
          <ConfirmPill list={list} />
          <span className="social-legend" aria-hidden="true">
            <span>
              <i className="idea" />
              Idea
            </span>
            <span>
              <i className="draft" />
              Draft
            </span>
            <span>
              <i className="scheduled" />
              Scheduled
            </span>
          </span>
          <div className="social-seg" role="group" aria-label="How much of the calendar to show">
            <button aria-pressed={view === 'week'} onClick={() => setCalendarView(list.id, 'week')}>
              Week
            </button>
            <button aria-pressed={view === 'month'} onClick={() => setCalendarView(list.id, 'month')}>
              Month
            </button>
          </div>
        </div>
        <div className="social-dow" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>{dayDate(week, i).toLocaleDateString(undefined, { weekday: 'short' })}</span>
          ))}
          <span className="gutter-label">{hasTargets ? 'Per week' : ''}</span>
        </div>
        {starts.map((start) => (
          <WeekRow key={start} list={list} start={start} today={today} label={weekLabel(start)} onOpen={setOpenId} />
        ))}
      </section>
      {openId && <IdeaModal list={list} id={openId} week={week} onClose={() => setOpenId(null)} />}
    </div>
  )
}
