import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Block, DayKey, List } from '../types'
import { useStore, type BlockRef, type Loc } from '../store'
import { carryCount, formatWeekRange, formatWeekTitle, reviewStats, weekNumber } from '../week'
import { describeBalance, goalBalance, goals } from '../goals'
import { celebrateWeek } from '../celebration'
import { snoozeReview } from '../review'

const DAY_LABEL: Record<DayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  weekend: 'Weekend',
  notes: 'Notes',
}

const DAY_SHORT: Record<DayKey, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  weekend: 'Wknd',
  notes: 'Notes',
}

const NOTES: Loc = { kind: 'day', day: 'notes' }

/** Where a triaged item can go: the day cards of this week. */
const SCHEDULE: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'weekend']

interface TriageItem {
  block: Block
  ref: BlockRef
}

/** Every open to-do in Notes, at any depth, with the reference needed to act on it. */
function triageItems(blocks: Block[], parentId?: string): TriageItem[] {
  return blocks.flatMap((b) => {
    const own: TriageItem[] =
      b.type === 'todo' && !b.done ? [{ block: b, ref: { id: b.id, loc: NOTES, parentId } }] : []
    return [...own, ...(b.children?.length ? triageItems(b.children, b.id) : [])]
  })
}

interface PageTarget {
  label: string
  loc: Loc
}

/** Pages an item can be sent to: docs, and boards (into their first column). */
function pageTargets(lists: List[]): PageTarget[] {
  return lists.flatMap((l): PageTarget[] => {
    if (l.kind === 'journal' || l.kind === 'gantt') return []
    if (l.kind === 'board') {
      const col = l.columns?.[0]
      return col ? [{ label: l.name, loc: { kind: 'column', listId: l.id, columnId: col.id } }] : []
    }
    return [{ label: l.name, loc: { kind: 'list', listId: l.id } }]
  })
}

/** Inline editor HTML, shown read-only. */
function Rich({ html, className }: { html: string; className: string }) {
  if (!html.trim()) return <span className={className + ' empty'}>Untitled to-do</span>
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

function TriageRow({
  item,
  icebox,
  pages,
}: {
  item: TriageItem
  icebox: PageTarget | undefined
  pages: PageTarget[]
}) {
  const moveMany = useStore((s) => s.moveMany)
  const setDoneMany = useStore((s) => s.setDoneMany)
  const deleteMany = useStore((s) => s.deleteMany)
  const notify = useStore((s) => s.notify)
  const [menu, setMenu] = useState(false)

  useEffect(() => {
    if (!menu) return
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.triage-menu-wrap')) setMenu(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menu])

  const weeks = carryCount(item.block)
  const send = (to: Loc, label: string) => {
    moveMany([item.ref], to)
    notify(`Moved to ${label}`)
  }

  return (
    <li className="triage-item">
      <Rich html={item.block.text} className="triage-text" />
      {weeks > 0 && (
        <span
          className={'age-pill' + (weeks >= 3 ? ' stale' : '')}
          title={weeks === 1 ? 'Rolled over once' : `Rolled over ${weeks} weeks running`}
        >
          {weeks} {weeks === 1 ? 'wk' : 'wks'}
        </span>
      )}
      <div className="triage-actions">
        <span className="day-seg" role="group" aria-label="Schedule for">
          {SCHEDULE.map((k) => (
            <button
              key={k}
              title={`Schedule for ${DAY_LABEL[k]}`}
              aria-label={`Schedule for ${DAY_LABEL[k]}`}
              onClick={() => send({ kind: 'day', day: k }, DAY_LABEL[k])}
            >
              {DAY_SHORT[k]}
            </button>
          ))}
        </span>
        {icebox && (
          <button className="triage-btn" onClick={() => send(icebox.loc, icebox.label)}>
            {icebox.label}
          </button>
        )}
        {pages.length > 0 && (
          <span className="triage-menu-wrap">
            <button
              className={'triage-btn' + (menu ? ' open' : '')}
              aria-expanded={menu}
              onClick={() => setMenu((o) => !o)}
            >
              Send to…
            </button>
            {menu && (
              <div className="slash-menu triage-menu" onMouseDown={(e) => e.stopPropagation()}>
                <div className="menu-label">Pages</div>
                {pages.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => {
                      setMenu(false)
                      send(p.loc, p.label)
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </span>
        )}
        <button
          className="triage-btn"
          onClick={() => {
            setDoneMany([item.ref], true)
            notify('Checked off')
          }}
        >
          Done
        </button>
        <button className="triage-btn danger" onClick={() => deleteMany([item.ref])}>
          Drop
        </button>
      </div>
    </li>
  )
}

function Stat({ num, label }: { num: string | number; label: string }) {
  return (
    <div className="stat">
      <span className="stat-num">{num}</span>
      <span className="stat-label">{label}</span>
    </div>
  )
}

/** The review floats over the week; a click outside or Escape means "later". */
function Sheet({ onDismiss, children }: { onDismiss: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    ref.current?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // The palette and a triage menu each close on Escape themselves; the sheet stays.
      if (useStore.getState().palette || document.querySelector('.triage-menu')) return
      onDismiss()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onDismiss])

  return (
    <div className="review-overlay" onMouseDown={(e) => e.target === e.currentTarget && onDismiss()}>
      <div className="review-sheet" role="dialog" aria-modal="true" aria-label="Weekly review" tabIndex={-1} ref={ref}>
        {children}
      </div>
    </div>
  )
}

/**
 * The Monday review: how last week went, and a pass over what rolled into
 * Notes so each item gets a day, a page, a check, or the bin. It floats over
 * whatever is open, so finishing it lands you right where you were.
 */
export function ReviewView() {
  const open = useStore((s) => s.reviewOpen)
  const setReviewOpen = useStore((s) => s.setReviewOpen)
  const week = useStore((s) => s.data.archive[0])
  const archive = useStore((s) => s.data.archive)
  const goalList = useStore((s) => goals(s.data))
  const notes = useStore((s) => s.data.week.days.notes)
  const lists = useStore((s) => s.data.lists)
  const markReviewed = useStore((s) => s.markReviewed)
  const notify = useStore((s) => s.notify)

  const stats = useMemo(() => (week ? reviewStats(week) : null), [week])
  // Where last week's finished time went, goal by goal, and which goals got nothing.
  const goalText = useMemo(
    () => (week && goalList.length ? describeBalance(goalBalance(goalList, week, archive.slice(1)), 'last week') : null),
    [week, goalList, archive],
  )
  const items = useMemo(
    () => [...triageItems(notes)].sort((a, b) => carryCount(b.block) - carryCount(a.block)),
    [notes],
  )
  const targets = useMemo(() => pageTargets(lists), [lists])
  const icebox = targets.find((t) => /icebox/i.test(t.label))
  const pages = targets.filter((t) => t !== icebox)

  if (!open) return null

  const close = () => setReviewOpen(false)

  if (!week || !stats) {
    return (
      <Sheet onDismiss={close}>
        <div className="view review-view">
          <header className="view-head">
            <div className="view-heading">
              <span className="eyebrow">Weekly review</span>
              <h1 className="view-title">Nothing to review yet</h1>
            </div>
            <div className="view-tools">
              <button className="ghost-btn" onClick={close}>
                Close
              </button>
            </div>
          </header>
          <p className="day-hint">The first review opens once a week has been archived.</p>
        </div>
      </Sheet>
    )
  }

  /** Not now: the sheet stays away for the rest of today, and the week header keeps its dot. */
  const later = () => {
    if (!week.reviewed) snoozeReview(week.id)
    close()
  }

  const finish = () => {
    celebrateWeek(week)
    markReviewed(week.id)
    close()
  }

  /** No time to triage: everything stays in Notes and the review is done. */
  const carryAll = () => {
    finish()
    notify(items.length === 1 ? '1 item carried over in Notes' : `${items.length} items carried over in Notes`)
  }

  return (
    <Sheet onDismiss={later}>
    <div className="view review-view">
      <header className="view-head">
        <div className="view-heading">
          <span className="eyebrow">
            Weekly review · Week {weekNumber(week.start)} · {formatWeekRange(week.start)}
          </span>
          <h1 className="view-title">Week of {formatWeekTitle(week.start)}</h1>
        </div>
        <div className="view-tools">
          {week.reviewed ? (
            <>
              <span className="chip">Reviewed</span>
              <button className="ghost-btn" onClick={close}>
                Close
              </button>
            </>
          ) : (
            <>
              <button className="ghost-btn subtle" onClick={later}>
                Later
              </button>
              <button className="primary-btn small" onClick={finish}>
                Finish review
              </button>
            </>
          )}
        </div>
      </header>

      <section className="review-stats" aria-label="How last week went">
        <Stat num={stats.done} label="Done" />
        <Stat num={stats.carried} label="Carried" />
        <Stat num={stats.finished === null ? '—' : `${stats.finished}%`} label="Finished" />
        <div className="stat by-day">
          <span className="stat-label">By day</span>
          <div className="rd-row">
            {stats.days.map((d) => (
              <div
                key={d.key}
                className={'rd' + (d.key === stats.bestDay ? ' best' : '')}
                title={d.key === stats.bestDay ? 'Most done' : undefined}
              >
                <span className="rd-name">{DAY_SHORT[d.key]}</span>
                <span className="rd-num">{d.done}</span>
                <span className="rd-of">of {d.total}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
      {goalText && <p className="review-goals">{goalText}</p>}

      <div className="review-cols">
        <section className="day-card review-card" aria-label="To triage">
          <header className="day-head">
            <div className="day-title">
              <span className="day-name">To triage</span>
              <span className="day-meta">
                {items.length === 0 ? 'nothing waiting' : `${items.length} in Notes`}
              </span>
            </div>
            {items.length > 0 && !week.reviewed && (
              <button
                className="ghost-btn carry-all"
                title="Keep everything in Notes and finish the review"
                onClick={carryAll}
              >
                Carry all over
              </button>
            )}
          </header>
          {items.length === 0 ? (
            <p className="day-hint">Nothing waiting in Notes. Clean slate.</p>
          ) : (
            <>
              <ul className="triage-list">
                {items.map((it) => (
                  <TriageRow key={it.block.id} item={it} icebox={icebox} pages={pages} />
                ))}
              </ul>
              <p className="review-foot">Anything you don’t place stays in Notes.</p>
            </>
          )}
        </section>

        <section className="day-card review-card" aria-label="Done last week">
          <header className="day-head">
            <div className="day-title">
              <span className="day-name">Done</span>
              <span className="day-meta">
                {stats.done === 0 ? 'nothing checked off' : `${stats.done} checked off`}
              </span>
            </div>
          </header>
          {stats.doneByDay.length === 0 ? (
            <p className="day-hint">Nothing was checked off last week.</p>
          ) : (
            stats.doneByDay.map((g) => (
              <div key={g.key} className="done-group">
                <div className="menu-label">{DAY_LABEL[g.key]}</div>
                <ul className="done-list">
                  {g.blocks.map((b) => (
                    <li key={b.id} className="done-item">
                      <span className="done-check" aria-hidden="true">
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                          <path d="M1.5 5.5L4 8l4.5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                      <Rich html={b.text} className="done-text" />
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
    </Sheet>
  )
}
