import { parseISODate, toISODate } from './week'

/**
 * Workback planning: schedule a board's cards backwards from a due date on working days.
 *
 * Pure functions over plain data, so the WebMCP tool and any UI share one scheduler. Each card
 * is sized by its estimate and placed as late as it can be: the tasks nothing waits for end on the
 * due date, and every other task ends the working day before the earliest task that depends on it.
 */

const DAY = 86_400_000

export interface WorkbackCard {
  id: string
  name: string
  /** Working days; absent → 1. */
  estimate?: number
  /** Ids of cards this one waits for. Unknown ids are ignored. */
  dependsOn: string[]
}

export interface WorkbackTask {
  cardId: string
  name: string
  /** ISO dates, inclusive; both fall on working days. */
  start: string
  end: string
  /** Working days the bar covers. */
  days: number
  /** Card ids this task waits for, in the board's order. */
  dependsOn: string[]
}

export interface WorkbackPlan {
  /** Earliest start first, so the chart reads top to bottom. */
  tasks: WorkbackTask[]
  /** The due date, or the last working day before it when it falls on a weekend. */
  due: string
  /** Names of cards that had no usable estimate and were given one day. */
  defaulted: string[]
  /** Names of cards linked to nothing, so they run side by side and all end on the due date. */
  unlinked: string[]
  /** Tasks whose start has already passed, earliest first. */
  late: { name: string; start: string }[]
}

/**
 * "3", "3d", "3 days", "1.5", "2w", "2 weeks", "4h" → working days.
 * Empty → undefined; anything else → null, so callers can say what went wrong.
 */
export function parseEstimate(raw: string): number | undefined | null {
  const s = raw.trim().toLowerCase()
  if (!s) return undefined
  const m = /^(\d+(?:\.\d+)?)\s*(d|days?|w|wks?|weeks?|h|hrs?|hours?)?$/.exec(s)
  if (!m) return null
  const n = Number(m[1])
  const unit = m[2]?.[0]
  const days = unit === 'w' ? n * 5 : unit === 'h' ? n / 8 : n
  return days > 0 ? Math.round(days * 100) / 100 : null
}

/** Days for people: 3 → "3d", 1.5 → "1.5d". */
export function formatEstimate(days: number): string {
  return `${Number.isInteger(days) ? days : days.toFixed(1).replace(/\.0$/, '')}d`
}

export function isWorkingDay(d: Date): boolean {
  const w = d.getDay()
  return w !== 0 && w !== 6
}

/** The day itself when it is a working day, otherwise the Friday before. */
export function prevWorkingDay(d: Date): Date {
  const out = new Date(d)
  while (!isWorkingDay(out)) out.setDate(out.getDate() - 1)
  return out
}

/** The day itself when it is a working day, otherwise the Monday after. */
export function nextWorkingDay(d: Date): Date {
  const out = new Date(d)
  while (!isWorkingDay(out)) out.setDate(out.getDate() + 1)
  return out
}

/** `n` working days away from a working day (`n` < 0 goes back), skipping weekends. */
export function shiftWorkingDays(d: Date, n: number): Date {
  const out = new Date(d)
  const step = n < 0 ? -1 : 1
  for (let left = Math.abs(n); left > 0; ) {
    out.setDate(out.getDate() + step)
    if (isWorkingDay(out)) left--
  }
  return out
}

/** Dependencies first. Throws naming the cycle when the links loop. */
function topoOrder(cards: WorkbackCard[]): WorkbackCard[] {
  const byId = new Map(cards.map((c) => [c.id, c]))
  const indeg = new Map(cards.map((c) => [c.id, 0]))
  const dependents = new Map<string, string[]>(cards.map((c) => [c.id, []]))
  for (const c of cards) {
    for (const dep of c.dependsOn) {
      if (!byId.has(dep)) continue
      indeg.set(c.id, (indeg.get(c.id) ?? 0) + 1)
      dependents.get(dep)!.push(c.id)
    }
  }
  const ready = cards.filter((c) => indeg.get(c.id) === 0)
  const out: WorkbackCard[] = []
  while (ready.length) {
    const c = ready.shift()!
    out.push(c)
    for (const id of dependents.get(c.id) ?? []) {
      const n = (indeg.get(id) ?? 1) - 1
      indeg.set(id, n)
      if (n === 0) ready.push(byId.get(id)!)
    }
  }
  if (out.length < cards.length) {
    const stuck = cards.filter((c) => (indeg.get(c.id) ?? 0) > 0)
    // Walk the loop from one stuck card so the message reads as a chain.
    const chain = [stuck[0]]
    const seen = new Set([stuck[0].id])
    for (;;) {
      const next = chain[chain.length - 1].dependsOn.map((id) => byId.get(id)).find((c) => c && (indeg.get(c.id) ?? 0) > 0)
      if (!next || seen.has(next.id)) {
        if (next) chain.push(next)
        break
      }
      seen.add(next.id)
      chain.push(next)
    }
    throw new Error(`These cards depend on each other in a loop: ${chain.map((c) => `"${c.name}"`).join(' → ')}.`)
  }
  return out
}

/** Schedule `cards` backwards from `dueISO` on working days. */
export function planWorkback(cards: WorkbackCard[], dueISO: string, today = new Date()): WorkbackPlan {
  const ids = new Set(cards.map((c) => c.id))
  const clean = cards.map((c) => ({ ...c, dependsOn: c.dependsOn.filter((id) => ids.has(id) && id !== c.id) }))
  const ordered = topoOrder(clean)
  const dueDay = prevWorkingDay(parseISODate(dueISO))

  const dependents = new Map<string, WorkbackCard[]>(clean.map((c) => [c.id, []]))
  for (const c of clean) for (const dep of c.dependsOn) dependents.get(dep)!.push(c)

  // Backward pass: a task ends the working day before the earliest task waiting on it.
  const starts = new Map<string, Date>()
  const tasks = new Map<string, WorkbackTask>()
  const defaulted: string[] = []
  for (const c of [...ordered].reverse()) {
    const waiting = dependents.get(c.id) ?? []
    let end = dueDay
    for (const w of waiting) {
      const before = shiftWorkingDays(starts.get(w.id)!, -1)
      if (before < end) end = before
    }
    const est = c.estimate
    if (est == null) defaulted.push(c.name)
    const days = Math.max(1, Math.ceil(est ?? 1))
    const start = shiftWorkingDays(end, -(days - 1))
    starts.set(c.id, start)
    tasks.set(c.id, { cardId: c.id, name: c.name, start: toISODate(start), end: toISODate(end), days, dependsOn: c.dependsOn })
  }

  const index = new Map(clean.map((c, i) => [c.id, i]))
  const sorted = [...tasks.values()].sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || index.get(a.cardId)! - index.get(b.cardId)!,
  )
  const unlinked =
    clean.length > 1 ? clean.filter((c) => !c.dependsOn.length && !(dependents.get(c.id) ?? []).length).map((c) => c.name) : []
  const todayISO = toISODate(new Date(today.getFullYear(), today.getMonth(), today.getDate()))
  const late = sorted.filter((t) => t.start < todayISO).map((t) => ({ name: t.name, start: t.start }))

  return { tasks: sorted, due: toISODate(dueDay), defaulted, unlinked, late }
}

/** Calendar days between two ISO dates, for callers that size bars. */
export function spanDays(startISO: string, endISO: string): number {
  return Math.round((parseISODate(endISO).getTime() - parseISODate(startISO).getTime()) / DAY) + 1
}
