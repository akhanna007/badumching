import type { AppData, Block, DayKey, List, Week } from './types'
import { DAY_KEYS } from './types'
import { TAG_COLORS, type Loc } from './store'
import { plainText } from './text'
import { blockMinutes, formatMinutes } from './capacity'
import { formatWeekShort } from './week'

/**
 * Goals: blocks of type `goal` on whichever page the settings name as the goals page. Any item
 * anywhere may carry one optional `goalId`; most carry none, and nothing here assumes otherwise.
 */

export interface Goal {
  id: string
  block: Block
  /** The goal's name as plain text. */
  name: string
  /** The goal's colour, from the tag palette. */
  hue: string
}

export const goalsPage = (data: AppData): List | undefined =>
  data.settings.goalsPageId ? data.lists.find((l) => l.id === data.settings.goalsPageId) : undefined

/** A stable palette index for a goal that never chose a colour. */
function hueIndex(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return h % TAG_COLORS.length
}

export const goalHue = (b: Block): string => TAG_COLORS[(b.hue ?? hueIndex(b.id)) % TAG_COLORS.length]

function collect(blocks: Block[], out: Goal[]) {
  for (const b of blocks) {
    if (b.type === 'goal') {
      out.push({ id: b.id, block: b, name: plainText(b.text).trim() || 'Untitled goal', hue: goalHue(b) })
    }
    if (b.children?.length) collect(b.children, out)
  }
}

let cache: { items: Block[] | undefined; list: Goal[] } | null = null

/** Every goal, in page order. The same array comes back until the goals page changes, so selectors stay stable. */
export function goals(data: AppData): Goal[] {
  const items = goalsPage(data)?.items
  if (cache && cache.items === items) return cache.list
  const list: Goal[] = []
  if (items) collect(items, list)
  cache = { items, list }
  return list
}

export const goalById = (data: AppData, id?: string): Goal | undefined =>
  id ? goals(data).find((g) => g.id === id) : undefined

export const isGoalsLoc = (data: AppData, loc?: Loc): boolean =>
  !!loc && loc.kind === 'list' && loc.listId === data.settings.goalsPageId

export interface Linked {
  day: DayKey
  block: Block
  parentId?: string
}

function linkedIn(blocks: Block[], goalId: string, day: DayKey, parentId: string | undefined, out: Linked[]) {
  for (const b of blocks) {
    if (b.goalId === goalId) out.push({ day, block: b, parentId })
    if (b.children?.length) linkedIn(b.children, goalId, day, b.id, out)
  }
}

/** The days that count as planned: Notes is the unplanned pile, so it stays out of every goal readout. */
const PLANNED: DayKey[] = DAY_KEYS.filter((d) => d !== 'notes')

/** This week's planned items that serve a goal, in day order. */
export function weekLinks(week: Week, goalId: string): Linked[] {
  const out: Linked[] = []
  for (const day of PLANNED) linkedIn(week.days[day] ?? [], goalId, day, undefined, out)
  return out
}

export interface GoalStats {
  minutes: number
  open: number
  done: number
  /** Start of the most recent archived week with an item for this goal, when this week has none. */
  lastTouched?: string
}

export function goalStats(week: Week, archive: Week[], goalId: string): GoalStats {
  const links = weekLinks(week, goalId)
  let minutes = 0
  let open = 0
  let done = 0
  for (const { block } of links) {
    minutes += blockMinutes(block).minutes
    if (block.type === 'todo') {
      if (block.done) done++
      else open++
    }
  }
  let lastTouched: string | undefined
  if (!links.length) {
    // Archived weeks are newest first.
    const past = archive.find((w) => weekLinks(w, goalId).length > 0)
    lastTouched = past?.start
  }
  return { minutes, open, done, lastTouched }
}

/** "3h 45m this week · 2 open · 2 done", or what stands in for it when the week has nothing. */
export function readout(stats: GoalStats): string {
  if (!stats.open && !stats.done && !stats.minutes) {
    return stats.lastTouched ? `Nothing this week · last touched ${formatWeekShort(stats.lastTouched)}` : 'Nothing this week'
  }
  const parts = [
    stats.minutes ? `${formatMinutes(stats.minutes)} this week` : null,
    stats.open ? `${stats.open} open` : null,
    stats.done ? `${stats.done} done` : null,
  ]
  return parts.filter(Boolean).join(' · ')
}

/** How much of the week is on a goal: planned to-dos with a link, over all planned to-dos. */
export function weekAlignment(week: Week): { linked: number; total: number } {
  let linked = 0
  let total = 0
  const walk = (blocks: Block[]) => {
    for (const b of blocks) {
      if (b.type === 'todo' && !b.eventId) {
        total++
        if (b.goalId) linked++
      }
      if (b.children?.length) walk(b.children)
    }
  }
  for (const day of PLANNED) walk(week.days[day] ?? [])
  return { linked, total }
}
