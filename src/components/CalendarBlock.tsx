import { useState } from 'react'
import type { Block, List } from '../types'
import { useStore, type Loc } from '../store'
import { parseISODate, toISODate } from '../week'
import { monthGrid, monthItemCount, monthLabel, monthOf, shiftMonth } from '../months'
import { AddBlock, BlockItem, DocContext } from './BlockItem'
import { DropLine, useTodoDrop } from './TodoSection'

const NONE: Block[] = []
const todayISO = () => toISODate(new Date())

const IconChevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={dir === 'left' ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'} />
  </svg>
)

/** One day: its items as a small checklist, and a drop target for lines from the page or from other days. */
function DayCell({ list, date, month, today }: { list: List; date: string; month: string; today: string }) {
  const loc: Loc = { kind: 'schedule', listId: list.id, date }
  const items = list.schedule?.[date] ?? NONE
  // The calendar itself stays on the page: dropped onto one of its own days it would show inside itself.
  const { over, slot, dropProps } = useTodoDrop(loc, false, { accept: (b) => b.type !== 'calendar' })
  const d = parseISODate(date)
  const dow = d.getDay()
  const cls = [
    'cal-day',
    date === today && 'today',
    date < today && 'past',
    (dow === 0 || dow === 6) && 'weekend',
    !date.startsWith(month) && 'other',
    dow === 1 && 'first',
    !items.length && 'empty',
    over && 'drag-over',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={cls} data-date={date} {...dropProps}>
      <div className="cal-day-head">
        <span className="cal-day-name">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
        <span className="cal-day-num">{d.getDate()}</span>
        {d.getDate() === 1 && <span className="cal-day-month">{d.toLocaleDateString(undefined, { month: 'short' })}</span>}
      </div>
      <div
        className="cal-day-body"
        onClick={(e) => {
          // Click anywhere empty in the day → start an item there. The calendar sits inside a block of
          // its own, so only the day's items count as one.
          const target = e.target as HTMLElement
          if (target.closest('.cal-items .block, button, input, label, [contenteditable="true"]')) return
          e.currentTarget.querySelector<HTMLInputElement>('.add-input')?.focus()
        }}
      >
        <ul className="todos cal-items">
          {items.map((b) => (
            <BlockItem key={b.id} block={b} siblings={items} loc={loc} grabAnywhere className="cal-item" />
          ))}
        </ul>
        <AddBlock loc={loc} placeholder="+ Add" />
      </div>
      <DropLine slot={slot} />
    </div>
  )
}

/**
 * A month calendar on a page, showing the page's dated items (its `schedule`) and taking new ones:
 * typed onto a day, or dragged there from the page or another day. The month shown is the block's
 * own passing state; the items are the page's, so a second calendar on the page would show the same
 * days, and the page keeps one.
 */
export function CalendarBlock({ loc }: { block: Block; loc?: Loc; parentId?: string }) {
  const listId = loc && 'listId' in loc ? loc.listId : undefined
  const list = useStore((s) => (listId ? s.data.lists.find((l) => l.id === listId) : undefined))
  const [month, setMonth] = useState(() => monthOf(todayISO()))

  if (!list || loc?.kind === 'schedule') {
    return <div className="cal cal-note">A calendar shows the dated items of the page it sits on; put it on a page, among its lines.</div>
  }

  const today = todayISO()
  const thisMonth = monthOf(today)
  const rows = monthGrid(month)
  const count = monthItemCount(list, month)
  const any = Object.keys(list.schedule ?? {}).length > 0

  return (
    <DocContext.Provider value={false}>
      <div className="cal" aria-label="Calendar">
        <div className="cal-bar">
          <button className="week-nav" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
            <IconChevron dir="left" />
          </button>
          <span className="cal-month">{monthLabel(month)}</span>
          <button className="week-nav" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
            <IconChevron dir="right" />
          </button>
          {month !== thisMonth && (
            <button className="ghost-btn subtle cal-today" onClick={() => setMonth(thisMonth)}>
              Today
            </button>
          )}
          {count > 0 && (
            <span className="cal-count">
              {count} {count === 1 ? 'item' : 'items'}
            </span>
          )}
        </div>
        <div className="cal-dow" aria-hidden="true">
          {rows[0].map((date) => (
            <span key={date}>{parseISODate(date).toLocaleDateString(undefined, { weekday: 'short' })}</span>
          ))}
        </div>
        {rows.map((row) => (
          <div className="cal-week" key={row[0]}>
            {row.map((date) => (
              <DayCell key={date} list={list} date={date} month={month} today={today} />
            ))}
          </div>
        ))}
        {!any ? (
          <div className="cal-hint">Click a day to add something, or drag lines from the page onto a day.</div>
        ) : (
          count === 0 && <div className="cal-hint cal-quiet">Nothing this month.</div>
        )}
      </div>
    </DocContext.Provider>
  )
}
