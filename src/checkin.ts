/**
 * Daily check-in pages: a fixed set of questions answered once a day. Answers are kept per
 * question so they can be read back, summarised and carried into the week. Pure functions only.
 */
import { dayDate, parseISODate, toISODate } from './week'
import { WEEKDAYS, type Checkin, type CheckinQuestion, type DayKey } from './types'

/** The ISO date `n` days after (or before) `date`. */
export function addDays(date: string, n: number): string {
  const d = parseISODate(date)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

/** The questions a new check-in page starts with; every one can be edited or removed. */
export const DEFAULT_QUESTIONS: Omit<CheckinQuestion, 'id'>[] = [
  { text: 'What did I do well today?' },
  { text: 'What did I do that I could have done better?' },
  { text: "What did I do that I shouldn't have done?" },
  { text: "What didn't I do that I should have done?" },
  { text: 'What do I want to do tomorrow?', tomorrow: true },
  { text: 'Quick summary of the day', hint: "Here you write the day's summary" },
]

/**
 * One check-in per date, with an id made from the date: two devices that start the same day's
 * check-in make the same record, so sync merges their answers instead of keeping two.
 */
export const checkinId = (date: string) => `ci-${date}`

export const hasAnswers = (c: Checkin | undefined): boolean =>
  !!c && Object.values(c.answers).some((a) => a.trim().length > 0)

/** Days in a row with a check-in, ending today, or yesterday while today's is still to come. */
export function streak(checkins: Checkin[], today: string): number {
  const done = new Set(checkins.filter(hasAnswers).map((c) => c.date))
  let day = done.has(today) ? today : addDays(today, -1)
  let n = 0
  while (done.has(day)) {
    n++
    day = addDays(day, -1)
  }
  return n
}

/** The last `count` days, oldest first, each marked with whether it has a check-in. */
export function recentDays(checkins: Checkin[], today: string, count = 28): { date: string; done: boolean }[] {
  const done = new Set(checkins.filter(hasAnswers).map((c) => c.date))
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i - count + 1)
    return { date, done: done.has(date) }
  })
}

/** The lines of a "tomorrow" answer as to-do texts: one per line, list markers dropped. */
export function tomorrowLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)]|\[\s?\])\s*/, '').trim())
    .filter(Boolean)
}

/**
 * Where tomorrow's to-dos go on the week that starts `weekStart`: tomorrow's weekday card, the
 * Weekend card, or Notes when tomorrow falls outside this week (a Sunday check-in; Notes is
 * where the next week picks up what's waiting).
 */
export function tomorrowTarget(weekStart: string, date: string): { day: DayKey; label: string } {
  const tomorrow = addDays(date, 1)
  const weekday = WEEKDAYS.find((d) => toISODate(dayDate(weekStart, d.offset)) === tomorrow)
  if (weekday) return { day: weekday.key, label: weekday.label }
  if (tomorrow === toISODate(dayDate(weekStart, 5)) || tomorrow === toISODate(dayDate(weekStart, 6))) {
    return { day: 'weekend', label: 'the weekend' }
  }
  return { day: 'notes', label: 'Notes' }
}

/** "Saturday, 6 December" */
export const longDate = (date: string) =>
  parseISODate(date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
