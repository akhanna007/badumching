/**
 * The goals banner: the week's goals as a flat, bold infographic. One tinted panel per goal in its
 * own colour, a dot per to-do (filled when done), the name in heavy capitals, and a dark pill that
 * strings the goals together. With no goals on the week, three panels say how to start.
 *
 * Pure model: no DOM, so it can be tested. The banner component draws what this returns.
 */

/** The cover value that selects the goals banner instead of a photo. */
export const GOALS_COVER = 'badumching:goals'

export interface BannerGoal {
  name: string
  /** The goal's colour as #rrggbb. */
  color: string
  done: number
  total: number
}

export interface Panel {
  name: string
  color: string
  /** One entry per dot: true when filled. */
  dots: boolean[]
  /** "3 of 5 done", "4 to go", "All 4 done". */
  status: string
  finished: boolean
}

export interface BannerModel {
  panels: Panel[]
  /** The words in the dark pill, each in its panel's colour, joined by arrows. */
  chain: { text: string; color: string }[]
  /** The pill's closing note: totals, or how to begin. */
  note: string
  /** Whether these are the starter panels (no goals yet). */
  starter: boolean
  /** One sentence for screen readers. */
  label: string
}

/** Bright, flat colours for the starter panels. */
export const STARTER_COLORS = ['#e2552e', '#2f5bea', '#14a38b']

/** More dots than this and each dot stands for a share of the goal instead of one to-do. */
const MAX_DOTS = 20

export const MAX_PANELS = 4

/** The dots for a goal: one per to-do, or 20 in proportion when there are more. */
export function dotsFor(done: number, total: number): boolean[] {
  if (total <= 0) return []
  const count = Math.min(total, MAX_DOTS)
  const filled = total <= MAX_DOTS ? done : Math.round((done / total) * MAX_DOTS)
  return Array.from({ length: count }, (_, i) => i < filled)
}

export function statusFor(done: number, total: number): string {
  if (done >= total) return total === 1 ? 'Done' : `All ${total} done`
  if (done === 0) return `${total} to go`
  return `${done} of ${total} done`
}

const STARTER: Omit<Panel, 'color'>[] = [
  { name: 'Plan', dots: [true, true, false, false, false], status: 'Pick what this week is for', finished: false },
  { name: 'Do', dots: [true, true, true, false, false], status: 'One thing at a time', finished: false },
  { name: 'Celebrate', dots: [true, true, true, true, true], status: 'Notice what you finished', finished: true },
]

export function bannerModel(goals: BannerGoal[]): BannerModel {
  const active = goals.filter((g) => g.total > 0).sort((a, b) => b.total - a.total)
  if (!active.length) {
    const panels = STARTER.map((p, i) => ({ ...p, color: STARTER_COLORS[i] }))
    return {
      panels,
      chain: panels.map((p) => ({ text: p.name, color: p.color })),
      note: 'Link a to-do to a goal with # and it shows up here',
      starter: true,
      label: 'Goals banner: Plan, Do, Celebrate. Link a to-do to a goal with # and it shows up here.',
    }
  }
  const panels: Panel[] = active.map((g) => ({
    name: g.name,
    color: g.color,
    dots: dotsFor(g.done, g.total),
    status: statusFor(g.done, g.total),
    finished: g.done >= g.total,
  }))
  const done = active.reduce((n, g) => n + g.done, 0)
  const total = active.reduce((n, g) => n + g.total, 0)
  return {
    panels,
    chain: panels.slice(0, MAX_PANELS).map((p) => ({ text: p.name, color: p.color })),
    note: `${done} of ${total} done this week` + (active.length > MAX_PANELS ? ` · ${active.length - MAX_PANELS} more goals` : ''),
    starter: false,
    label: 'Goals this week: ' + panels.map((p) => `${p.name}, ${p.status}`).join('; ') + '.',
  }
}

/** The rimshot burst: a four-point star, centred on 0,0 with radius 1. */
export const BURST_PATH = 'M0 -1 Q0.18 -0.18 1 0 Q0.18 0.18 0 1 Q-0.18 0.18 -1 0 Q-0.18 -0.18 0 -1 Z'
