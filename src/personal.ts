/**
 * Small personal touches: the greeting with the owner's name, the browser tab's title, and how
 * far the week has got (which the tab icon shows). Pure functions, so they can be tested.
 */
import { countTodos, dayDate, toISODate, weekNumber } from './week'
import { WEEKDAYS, type DayKey, type Week } from './types'

export const APP_NAME = 'WeekPilot'

/** Longest name kept; it also goes into the assistant's instructions. */
export const MAX_NAME = 40

/** A typed name made safe to store: one line, trimmed, capped. Blank → undefined. */
export function cleanName(raw: string): string | undefined {
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
  return name || undefined
}

/** "Good morning, Ajay" by the hour of the day. */
export function greeting(name: string, hour: number): string {
  const part = hour < 5 ? 'evening' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
  return `Good ${part}, ${name}`
}

/** Which card on this week holds today, or null when today isn't in this week. */
export function todayKey(week: Week, now: Date): DayKey | null {
  const today = toISODate(now)
  const weekday = WEEKDAYS.find((d) => toISODate(dayDate(week.start, d.offset)) === today)
  if (weekday) return weekday.key
  if (toISODate(dayDate(week.start, 5)) === today || toISODate(dayDate(week.start, 6)) === today) return 'weekend'
  return null
}

/** Open to-dos on today's card. */
export function openToday(week: Week, now: Date): number {
  const key = todayKey(week, now)
  return key ? countTodos(week.days[key]).open : 0
}

/** "(4) Week 49 · WeekPilot": what's left today, then where you are. */
export function tabTitle(place: string, open: number): string {
  return (open > 0 ? `(${open}) ` : '') + `${place} · ${APP_NAME}`
}

export function weekPlace(week: Week): string {
  return `Week ${weekNumber(week.start)}`
}

/**
 * How many of the icon's three diamonds are lit: one per third of the week's to-dos done, and all
 * three (with the burst) once everything is done. A week with no to-dos shows the whole mark.
 */
export function litDiamonds(done: number, open: number): number {
  const total = done + open
  if (total === 0 || open === 0) return 3
  return Math.min(2, Math.floor((done / total) * 3))
}
