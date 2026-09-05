import type { AppData, Block, BlockType, Routine, Week } from './types'
import { DAY_KEYS } from './types'

const uid = () => crypto.randomUUID()

export function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** ISO date of the Monday of the week containing `d`. */
export function weekStart(d = new Date()): string {
  const date = new Date(d)
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  return toISODate(date)
}

export function emptyWeek(start: string): Week {
  return {
    id: uid(),
    start,
    days: Object.fromEntries(DAY_KEYS.map((k) => [k, []])) as unknown as Week['days'],
  }
}

export const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const

/** A fresh instance of a routine for one day. */
export function routineInstance(r: Routine): Block {
  return { id: uid(), type: 'todo', text: r.text, done: false, routineId: r.id }
}

/** Give every weekday an instance of each routine it doesn't have yet. */
export function stampRoutines(week: Week, routines: Routine[]): Week {
  if (!routines.length) return week
  const days = { ...week.days }
  for (const k of WEEKDAY_KEYS) {
    const missing = routines.filter((r) => !days[k].some((b) => b.routineId === r.id))
    if (!missing.length) continue
    // After the calendar events, ahead of the day's other to-dos.
    let cut = 0
    while (cut < days[k].length && days[k][cut].eventId) cut++
    days[k] = [...days[k].slice(0, cut), ...missing.map(routineInstance), ...days[k].slice(cut)]
  }
  return { ...week, days }
}

export function dayDate(start: string, offset: number): Date {
  const d = parseISODate(start)
  d.setDate(d.getDate() + offset)
  return d
}

export function formatWeekTitle(start: string): string {
  return parseISODate(start).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
}

export function formatWeekShort(start: string): string {
  return parseISODate(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** Upgrade data saved before blocks existed: bare items become to-dos. */
export function migrate(data: AppData): AppData {
  const fix = (blocks: Block[]): Block[] =>
    blocks.map((b) => ({
      ...b,
      type: (b.type ?? 'todo') as BlockType,
      children: b.children && fix(b.children),
    }))
  // Calendar events lead each day; earlier imports appended them after the to-dos.
  const eventsFirst = (blocks: Block[]): Block[] => [
    ...blocks.filter((b) => b.eventId),
    ...blocks.filter((b) => !b.eventId),
  ]
  const fixWeek = (w: Week): Week => ({
    ...w,
    days: Object.fromEntries(
      DAY_KEYS.map((k) => [k, eventsFirst(fix(w.days[k] ?? []))]),
    ) as unknown as Week['days'],
  })
  return {
    ...data,
    week: fixWeek(data.week),
    archive: data.archive.map(fixWeek),
    folders: data.folders ?? [],
    routines: data.routines ?? [],
    lists: data.lists.map((l) => ({
      ...l,
      // 'list' and 'doc' merged into one freeform Page kind.
      kind: l.kind === 'journal' || l.kind === 'board' || l.kind === 'gantt' ? l.kind : 'doc',
      items: fix(l.items),
    })),
  }
}

/**
 * Unfinished to-dos, including ones nested inside toggles or under calendar
 * events, as fresh copies. Events belong to their week and recurring to-dos
 * regenerate, so neither is carried.
 */
function unfinishedTodos(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => {
    if (b.eventId || b.routineId) return b.children?.length ? unfinishedTodos(b.children) : []
    if (b.type === 'todo' && !b.done) return [{ ...b, id: uid(), children: undefined, carried: true }]
    if (b.children?.length) return unfinishedTodos(b.children)
    return []
  })
}

/** Fresh copies with completed to-dos removed; other block types survive. */
function pruneDone(blocks: Block[]): Block[] {
  return blocks
    .filter((b) => !(b.type === 'todo' && b.done))
    .map((b) => ({ ...b, id: uid(), children: b.children && pruneDone(b.children) }))
}

/**
 * If the stored week is older than the current one: archive it untouched,
 * start a fresh week, and copy unfinished weekday to-dos into Notes for
 * triage (marked `carried`). Notes keeps everything except completed to-dos.
 */
export function rolloverIfNeeded(data: AppData): AppData {
  const current = weekStart()
  if (data.week.start >= current) return data

  const carried = DAY_KEYS.filter((k) => k !== 'notes').flatMap((k) =>
    unfinishedTodos(data.week.days[k]),
  )
  const fresh = stampRoutines(emptyWeek(current), data.routines ?? [])
  fresh.days.notes = [...pruneDone(data.week.days.notes), ...carried]

  return { ...data, week: fresh, archive: [data.week, ...data.archive] }
}

/** ISO-8601 week number of the week starting on `start` (a Monday). */
export function weekNumber(start: string): number {
  const thu = dayDate(start, 3)
  const jan4 = new Date(thu.getFullYear(), 0, 4)
  const jan4Week = new Date(jan4)
  jan4Week.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7))
  return Math.round((thu.getTime() - jan4Week.getTime()) / (7 * 86_400_000)) + 1
}

/** "Aug 31 – Sep 6" */
export function formatWeekRange(start: string): string {
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return `${fmt(parseISODate(start))} – ${fmt(dayDate(start, 6))}`
}

/** Open and done to-do counts, including ones nested inside toggles. */
export function countTodos(blocks: Block[]): { open: number; done: number } {
  return blocks.reduce(
    (acc, b) => {
      if (b.type === 'todo') acc[b.done ? 'done' : 'open']++
      if (b.children?.length) {
        const nested = countTodos(b.children)
        acc.open += nested.open
        acc.done += nested.done
      }
      return acc
    },
    { open: 0, done: 0 },
  )
}

export function weekTotals(week: Week): { open: number; done: number } {
  return countTodos(DAY_KEYS.flatMap((k) => week.days[k]))
}
