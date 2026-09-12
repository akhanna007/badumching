import { describe, expect, it, vi } from 'vitest'
import type { AppData, Block, DayKey, Week } from './types'

// Block text is HTML and the real helper reads it through the DOM; here a tag-stripper does.
vi.mock('./text', () => {
  const plainText = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  return {
    plainText,
    textLength: (html: string) => plainText(html).length,
    isBlankHtml: (html: string) => plainText(html) === '',
    looksLikeUrl: () => false,
    normalizeUrl: (s: string) => s,
  }
})

import { describeBalance, goalBalance, goals } from './goals'

const todo = (id: string, text: string, extra: Partial<Block> = {}): Block => ({ id, type: 'todo', text, done: false, ...extra })
const goal = (id: string, text: string): Block => ({ id, type: 'goal', text })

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

function data(): AppData {
  return {
    version: 1,
    week: week('w1', '2026-09-07', {
      mon: [todo('a', 'Screen candidates', { done: true, minutes: 90, goalId: 'hiring' }), todo('b', 'Debrief', { done: true, minutes: 60, goalId: 'hiring' })],
      tue: [todo('c', 'Migrate covers', { done: true, minutes: 45, goalId: 'migration' }), todo('d', 'Write tests', { minutes: 120, goalId: 'migration' })],
      wed: [todo('e', 'Expenses', { done: true, minutes: 30 })],
      notes: [todo('f', 'Intro chat', { goalId: 'mentoring' })],
    }),
    archive: [week('w0', '2026-08-31', { thu: [todo('g', '1:1', { done: true, goalId: 'mentoring' })] })],
    lists: [{ id: 'meta', name: 'IC Meta', kind: 'doc', items: [goal('hiring', 'Hiring'), goal('migration', 'The migration'), goal('mentoring', 'Mentoring')] }],
    folders: [],
    routines: [],
    settings: { accent: 'iris', theme: 'system', goalsPageId: 'meta' },
  }
}

describe('goalBalance', () => {
  it('splits finished time by goal and leaves Notes out of what counts as planned', () => {
    const d = data()
    const b = goalBalance(goals(d), d.week, d.archive)
    const by = Object.fromEntries(b.goals.map((s) => [s.goal.id, s]))
    expect(by.hiring.doneMinutes).toBe(150)
    expect(by.hiring.doneCount).toBe(2)
    expect(by.migration.doneMinutes).toBe(45)
    expect(by.migration.openMinutes).toBe(120)
    // The mentoring item sits in Notes, so the goal is starving, and last week's 1:1 says when it was last touched.
    expect(by.mentoring.starving).toBe(true)
    expect(by.mentoring.lastTouched).toBe('2026-08-31')
    expect(b.unlinkedDoneMinutes).toBe(30)
    expect(b.totalDoneMinutes).toBe(225)
  })

  it('reads like the review sentence', () => {
    const d = data()
    const text = describeBalance(goalBalance(goals(d), d.week, d.archive))
    expect(text).toBe(
      '67% of your finished time went to Hiring (2h30, 2 done), The migration got 45m (1 done), and Mentoring got nothing. ' +
        "13% (30m, 1 done) wasn't on any goal. Nothing planned this week for Mentoring (last touched Aug 31).",
    )
  })

  it('falls back to counts when nothing was estimated, and says so when nothing was finished', () => {
    const d = data()
    for (const day of Object.keys(d.week.days) as DayKey[]) for (const b of d.week.days[day]) delete b.minutes
    expect(describeBalance(goalBalance(goals(d), d.week, d.archive))).toMatch(/^Finished this week by count, since none of it had an estimate: Hiring 2, The migration 1, not on a goal 1\./)
    for (const day of Object.keys(d.week.days) as DayKey[]) for (const b of d.week.days[day]) b.done = false
    expect(describeBalance(goalBalance(goals(d), d.week, d.archive))).toMatch(/^Nothing was finished this week\./)
  })
})
