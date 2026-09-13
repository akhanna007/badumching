import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppData, Block, DayKey, Week } from './types'
import { canStartNextWeek, earlyRollover, nextWeekStart, rolloverIfNeeded, stableId } from './week'

const todo = (id: string, text: string, extra: Partial<Block> = {}): Block => ({ id, type: 'todo', text, done: false, ...extra })

const days = (over: Partial<Record<DayKey, Block[]>> = {}): Week['days'] => ({
  mon: [],
  tue: [],
  wed: [],
  thu: [],
  fri: [],
  weekend: [],
  notes: [],
  ...over,
})

const week = (id: string, start: string, over: Partial<Record<DayKey, Block[]>> = {}): Week => ({ id, start, days: days(over) })

/** The week of Monday 2026-09-07, mid-flight: some done, some open, one thing on the weekend. */
function data(start = '2026-09-07'): AppData {
  return {
    version: 1,
    week: week('w1', start, {
      mon: [todo('a', 'Screen candidates', { done: true }), todo('b', 'Debrief')],
      thu: [todo('c', 'Write tests', { carries: 1 })],
      weekend: [todo('d', 'Groceries')],
      notes: [todo('e', 'Intro chat'), todo('f', 'Old thing', { done: true })],
    }),
    archive: [{ ...week('w0', '2026-08-31'), reviewed: true }],
    lists: [],
    folders: [],
    routines: [{ id: 'r1', text: 'Inbox', repeat: 'weekdays' }],
    settings: { accent: 'iris', theme: 'system' },
  }
}

const sat = new Date(2026, 8, 12, 10)
const sun = new Date(2026, 8, 13, 21)
const fri = new Date(2026, 8, 11, 17)
const mon = new Date(2026, 8, 14, 9)

afterEach(() => vi.useRealTimers())

describe('nextWeekStart', () => {
  it('is the Monday after the week containing the date', () => {
    expect(nextWeekStart(sat)).toBe('2026-09-14')
    expect(nextWeekStart(sun)).toBe('2026-09-14')
    expect(nextWeekStart(mon)).toBe('2026-09-21')
  })
})

describe('canStartNextWeek', () => {
  it('is only offered on the weekend, while the board still shows the week that is ending', () => {
    expect(canStartNextWeek(data(), fri)).toBe(false)
    expect(canStartNextWeek(data(), sat)).toBe(true)
    expect(canStartNextWeek(data(), sun)).toBe(true)
    // Next week is already up.
    expect(canStartNextWeek(data('2026-09-14'), sun)).toBe(false)
    // The board is behind the calendar; the ordinary rollover has to catch it up first.
    expect(canStartNextWeek(data('2026-08-31'), sat)).toBe(false)
  })
})

describe('earlyRollover', () => {
  it('leaves the data alone outside the weekend', () => {
    const d = data()
    expect(earlyRollover(d, fri)).toBe(d)
    // Next week is already up: nothing more to start.
    const up = data('2026-09-14')
    expect(earlyRollover(up, sat)).toBe(up)
  })

  it('archives the week untouched, opens next week and carries the leftovers into Notes', () => {
    const d = data()
    const out = earlyRollover(d, sat)
    expect(out.week.start).toBe('2026-09-14')
    expect(out.week.id).toBe(stableId('week:2026-09-14'))
    // The old week is archived as it was, with its review open.
    expect(out.archive[0]).toBe(d.week)
    expect(out.archive[0].reviewed).toBeUndefined()
    expect(out.archive[1].id).toBe('w0')
    // Open to-dos from the days, the weekend's included, wait in Notes marked carried; done ones are gone.
    const notes = out.week.days.notes.map((b) => [b.text, b.carried ?? false, b.carries ?? 0])
    expect(notes).toEqual([
      ['Intro chat', false, 1],
      ['Debrief', true, 1],
      ['Write tests', true, 2],
      ['Groceries', true, 1],
    ])
    // Routines are stamped on the new week's weekdays.
    expect(out.week.days.mon.map((b) => b.routineId)).toEqual(['r1'])
    expect(out.week.days.weekend).toEqual([])
  })

  it('produces exactly what the Monday rollover would, so two devices merge instead of doubling', () => {
    const d = data()
    const early = earlyRollover(d, sun)
    vi.useFakeTimers()
    vi.setSystemTime(mon)
    const late = rolloverIfNeeded(d)
    expect(late).toEqual(early)
  })
})
