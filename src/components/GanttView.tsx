import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import type { GanttTask, List } from '../types'
import { TASK_HUES, useStore, type Loc } from '../store'
import { parseISODate, toISODate, weekStart } from '../week'
import { AddBlock, BlockItem } from './BlockItem'
import { isEnter } from '../keys'

const DAY = 86_400_000

/** One shared empty list, so a page without tasks doesn't hand effects a new array every render. */
const NO_TASKS: GanttTask[] = []

const fmt = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/** Bar padding around a name that rides inside it, and the gap to text placed beside a bar. */
const BAR_PAD = 9
const GAP_IN = 10
const GAP_OUT = 8

type DragMode = 'move' | 'start' | 'end'

// Names and dates are placed around each bar by measured width, so text never spills past the track.
let measureCtx: CanvasRenderingContext2D | null | undefined
let bodyFont = ''

function textWidth(text: string, size: number, weight = 400): number {
  if (measureCtx === undefined) measureCtx = document.createElement('canvas').getContext('2d')
  if (!measureCtx) return text.length * size * 0.55
  if (!bodyFont) bodyFont = getComputedStyle(document.body).fontFamily
  measureCtx.font = `${weight} ${size}px ${bodyFont}`
  return Math.ceil(measureCtx.measureText(text).width)
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const update = () => setMatches(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [query])
  return matches
}

function DatePopover({
  listId,
  task,
  align,
  waitsFor,
  onClose,
}: {
  listId: string
  task: GanttTask
  align: 'left' | 'right'
  /** Names of the tasks this one waits for. */
  waitsFor: string[]
  onClose: () => void
}) {
  const updateTask = useStore((s) => s.updateTask)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.date-pop, .gantt-dates')) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || isEnter(e)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const nights = Math.round(
    (parseISODate(task.end).getTime() - parseISODate(task.start).getTime()) / DAY,
  )
  const length = nights + 1

  return (
    <div
      className={'date-pop' + (align === 'left' ? ' align-left' : '')}
      role="dialog"
      aria-label={`Dates for ${task.name || 'task'}`}
    >
      <label>
        Start
        <input
          type="date"
          autoFocus
          value={task.start}
          onChange={(e) => e.target.value && updateTask(listId, task.id, { start: e.target.value })}
        />
      </label>
      <label>
        End
        <input
          type="date"
          value={task.end}
          onChange={(e) => e.target.value && updateTask(listId, task.id, { end: e.target.value })}
        />
      </label>
      {waitsFor.length > 0 && <p className="date-pop-after">After {waitsFor.join(', ')}</p>}
      <div className="date-pop-foot">
        <span className="date-pop-len">
          {length} {length === 1 ? 'day' : 'days'}
        </span>
        <button className="primary-btn small" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}

interface RowProps {
  listId: string
  task: GanttTask
  index: number
  chartStart: number
  chartEnd: number
  days: number
  todayTime: number
  /** Pixel width of a row's track, for placing text around the bar. */
  trackW: number
  /** Phone layout: the name and dates stack beside a bar that can't hold the name. */
  compact: boolean
  bandStyle: CSSProperties
  /** Names of the tasks this one waits for, shown in the dates popover. */
  waitsFor: string[]
}

function GanttRow({
  listId,
  task,
  index,
  chartStart,
  chartEnd,
  days,
  todayTime,
  trackW,
  compact,
  bandStyle,
  waitsFor,
}: RowProps) {
  const updateTask = useStore((s) => s.updateTask)
  const deleteTask = useStore((s) => s.deleteTask)
  const [editing, setEditing] = useState(false)
  const [drag, setDrag] = useState<{ mode: DragMode; delta: number } | null>(null)
  const dragRef = useRef<{ mode: DragMode; originX: number; pxPerDay: number; delta: number } | null>(null)
  const datesRef = useRef<HTMLButtonElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  const s0 = parseISODate(task.start).getTime()
  const e0 = parseISODate(task.end).getTime()

  /** The range a drag of `mode` by `delta` days would produce. */
  const rangeFor = (mode: DragMode, delta: number): [number, number] => {
    const d = delta * DAY
    if (mode === 'move') return [s0 + d, e0 + d]
    if (mode === 'start') return [Math.min(s0 + d, e0), e0]
    return [s0, Math.max(e0 + d, s0)]
  }

  // Preview range while dragging; falls back to the stored range.
  const [s, e] = drag ? rangeFor(drag.mode, drag.delta) : [s0, e0]

  const pct = (t: number) => ((t - chartStart) / (chartEnd - chartStart)) * 100

  const beginDrag = (mode: DragMode) => (ev: PointerEvent<HTMLElement>) => {
    // A name being edited keeps its native caret and selection.
    if (ev.currentTarget === nameRef.current && document.activeElement === nameRef.current) return
    if (ev.pointerType === 'mouse' && ev.button !== 0) return
    ev.preventDefault()
    ev.stopPropagation()
    const track = ev.currentTarget.closest('.gantt-row')?.querySelector('.gantt-track')
    if (!track) return
    dragRef.current = {
      mode,
      originX: ev.clientX,
      pxPerDay: track.getBoundingClientRect().width / days,
      delta: 0,
    }
    ev.currentTarget.setPointerCapture(ev.pointerId)
    setDrag({ mode, delta: 0 })
  }

  const onPointerMove = (ev: PointerEvent<HTMLElement>) => {
    const d = dragRef.current
    if (!d) return
    d.delta = Math.round((ev.clientX - d.originX) / d.pxPerDay)
    setDrag({ mode: d.mode, delta: d.delta })
  }

  // Commit from the ref, not React state: a quick flick can release before the last move has rendered.
  const endDrag = () => {
    const d = dragRef.current
    if (!d) return
    dragRef.current = null
    if (d.delta !== 0) {
      const [ns, ne] = rangeFor(d.mode, d.delta)
      updateTask(listId, task.id, { start: toISODate(new Date(ns)), end: toISODate(new Date(ne)) })
    } else if (d.mode === 'move') {
      // A press that never moved is a click on the bar: rename, with the caret at the end.
      const el = nameRef.current
      if (el) {
        el.focus()
        el.setSelectionRange(el.value.length, el.value.length)
      }
    }
    setDrag(null)
  }

  const closeDates = () => {
    setEditing(false)
    datesRef.current?.focus()
  }

  const [from, to] = TASK_HUES[(task.hue ?? index) % TASK_HUES.length]

  // ————— placing the name and the dates around the bar —————
  const pxPerDay = trackW / days
  const barL = ((s - chartStart) / DAY) * pxPerDay
  const barW = ((e + DAY - s) / DAY) * pxPerDay
  const barR = barL + barW
  const len = Math.round((e - s) / DAY) + 1
  const datesText = `${fmt(s)} – ${fmt(e)}`
  const nameW = textWidth(task.name || 'Task name', 12.5, 500) + 2
  const datesW = textWidth(datesText, compact ? 10.5 : 11.5)
  const lenW = textWidth(`${len}d`, 11)
  const edge = trackW - (compact ? 4 : 12)

  const showLen = !compact && len >= 5 && barW >= nameW + BAR_PAD * 2 + lenW + GAP_OUT
  const inside = barW >= nameW + BAR_PAD * 2 + (showLen ? lenW + GAP_OUT : 0)

  // Everything is placed from the left, so the row can keep a gutter past the track without shifting text.
  let nameLeft: number
  let datesLeft: number
  let stacked = false
  if (inside) {
    nameLeft = barL + BAR_PAD
    const after = barR + GAP_IN
    datesLeft = after + datesW <= edge ? after : barL - GAP_IN - datesW
  } else if (compact) {
    // Phone: the name over the dates, both flush to the same side of the bar.
    stacked = true
    const after = barR + GAP_OUT
    const fitsAfter = after + Math.max(nameW, datesW) <= edge
    nameLeft = fitsAfter ? after : barL - GAP_OUT - nameW
    datesLeft = fitsAfter ? after : barL - GAP_OUT - datesW
  } else {
    // Desktop: the name flanks the bar and the dates follow it, flipping to the other side when out of room.
    const after = barR + GAP_OUT
    if (after + nameW + GAP_OUT + datesW <= edge) {
      nameLeft = after
      datesLeft = after + nameW + GAP_OUT
    } else {
      nameLeft = barL - GAP_OUT - nameW
      datesLeft = nameLeft - GAP_OUT - datesW
    }
  }
  const nameStyle: CSSProperties = {
    left: nameLeft,
    width: inside ? barW - BAR_PAD * 2 - (showLen ? lenW + GAP_OUT : 0) : nameW,
  }
  const datesStyle: CSSProperties = { left: datesLeft }
  // The popover opens towards whichever side of the dates has room for it.
  const popAlign: 'left' | 'right' = datesLeft + 200 <= trackW ? 'left' : 'right'

  const dragProps = {
    onPointerDown: beginDrag('move'),
    onPointerMove,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
  }

  return (
    <div
      className="gantt-row"
      data-task={task.id}
      style={{ '--row-a': from, '--row-b': to, animationDelay: `${index * 45}ms` } as CSSProperties}
    >
      <div className="gantt-track" aria-hidden="true">
        <span className="gantt-band" style={bandStyle} />
        <span
          className={'gantt-bar' + (drag ? ' dragging' : '')}
          style={{
            left: `${pct(s)}%`,
            width: `${pct(e + DAY) - pct(s)}%`,
            animationDelay: `${120 + index * 70}ms`,
          }}
          {...dragProps}
        >
          <i className="gantt-handle left" onPointerDown={beginDrag('start')} />
          <i className="gantt-handle right" onPointerDown={beginDrag('end')} />
          {showLen && <span className="gantt-len">{len}d</span>}
        </span>
        <span className="gantt-today" style={{ left: `${pct(todayTime)}%` }} />
      </div>
      <input
        ref={nameRef}
        className={'gantt-name' + (inside ? ' in' : '') + (stacked ? ' stacked' : '')}
        style={nameStyle}
        value={task.name}
        placeholder="Task name"
        aria-label="Task name"
        onChange={(ev) => updateTask(listId, task.id, { name: ev.target.value })}
        onKeyDown={(ev) => isEnter(ev) && ev.currentTarget.blur()}
        {...dragProps}
      />
      <span
        className={'gantt-dates-wrap' + (stacked ? ' stacked' : '') + (editing ? ' open' : '')}
        style={datesStyle}
      >
        <button
          ref={datesRef}
          className={'gantt-dates' + (drag ? ' live' : '')}
          title="Change dates"
          aria-expanded={editing}
          onClick={() => setEditing((o) => !o)}
        >
          {datesText}
        </button>
        {editing && (
          <DatePopover listId={listId} task={task} align={popAlign} waitsFor={waitsFor} onClose={closeDates} />
        )}
      </span>
      <button
        className="remove gantt-remove"
        aria-label={`Delete ${task.name || 'task'}`}
        onClick={() => deleteTask(listId, task.id)}
      >
        ×
      </button>
    </div>
  )
}

interface LinesProps {
  tasks: GanttTask[]
  /** Vertical centre of each task's row, by task id, in the chart's pixels. */
  rowYs: Record<string, number>
  /** Where the tracks start, in the chart's pixels. */
  left: number
  chartStart: number
  chartEnd: number
  trackW: number
}

/** A curve from the end of each task a task waits for to its own start, in that bar's colour; dashed red when the order is broken. */
function DependencyLines({ tasks, rowYs, left, chartStart, chartEnd, trackW }: LinesProps) {
  const byId = new Map(tasks.map((task, index) => [task.id, { task, index }]))
  const x = (t: number) => left + ((t - chartStart) / (chartEnd - chartStart)) * trackW
  const links: { key: string; d: string; head: string; color: string; late: boolean }[] = []
  for (const t of tasks) {
    for (const depId of t.dependsOn ?? []) {
      const dep = byId.get(depId)
      const y1 = rowYs[depId]
      const y2 = rowYs[t.id]
      if (!dep || y1 == null || y2 == null) continue
      const x1 = x(parseISODate(dep.task.end).getTime() + DAY)
      const x2 = x(parseISODate(t.start).getTime())
      const late = x2 < x1 - 0.5
      const c = Math.min(40, Math.max(14, Math.abs(x2 - x1) / 2))
      links.push({
        key: `${depId}-${t.id}`,
        d: `M${x1} ${y1} C${x1 + c} ${y1}, ${x2 - c} ${y2}, ${x2} ${y2}`,
        head: `M${x2 - 5} ${y2 - 3.5} L${x2} ${y2} L${x2 - 5} ${y2 + 3.5}`,
        color: late ? '#e5484d' : TASK_HUES[(dep.task.hue ?? dep.index) % TASK_HUES.length][1],
        late,
      })
    }
  }
  if (!links.length) return null
  return (
    <svg className="gantt-links" aria-hidden="true">
      {links.map((l, i) => (
        <g
          key={l.key}
          className={'gantt-link' + (l.late ? ' late' : '')}
          style={{ color: l.color, animationDelay: `${400 + i * 60}ms` }}
        >
          <path d={l.d} />
          <path className="gantt-link-head" d={l.head} />
        </g>
      ))}
    </svg>
  )
}

const fmtDay = (iso: string) =>
  parseISODate(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

/** Task bars on a weekly grid, each carrying its name, with a today line and a calendar head. */
export function GanttBody({ list }: { list: List }) {
  const addTask = useStore((s) => s.addTask)
  const ensureTaskHues = useStore((s) => s.ensureTaskHues)
  const setView = useStore((s) => s.setView)
  const board = useStore((s) => s.data.lists.find((l) => l.id === list.workback?.boardId))
  const tasks = list.tasks ?? NO_TASKS
  const bodyRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const focusNew = useRef(false)
  const [trackW, setTrackW] = useState(0)
  const [, setFontsReady] = useState(false)
  const compact = useMediaQuery('(max-width: 760px)')
  const [rowYs, setRowYs] = useState<Record<string, number>>({})
  const [linkLeft, setLinkLeft] = useState(0)
  const nameOf = new Map(tasks.map((t) => [t.id, t.name]))

  // Connectors are drawn in pixels over the rows, so they follow wherever the rows really are.
  useLayoutEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const ys: Record<string, number> = {}
    body.querySelectorAll<HTMLElement>('.gantt-row[data-task]').forEach((el) => {
      ys[el.dataset.task!] = el.offsetTop + el.offsetHeight / 2
    })
    setRowYs(ys)
    setLinkLeft(headRef.current?.offsetLeft ?? 0)
  }, [tasks, trackW, compact])

  // Tasks saved before colors were stored get one each, so bars stop changing color when a row is deleted.
  useEffect(() => {
    if (list.tasks?.some((t) => t.hue == null)) ensureTaskHues(list.id)
  }, [list.id, list.tasks, ensureTaskHues])

  // After adding, drop the caret into the new row's name so it can be typed over straight away.
  useEffect(() => {
    if (!focusNew.current) return
    focusNew.current = false
    const inputs = bodyRef.current?.querySelectorAll<HTMLInputElement>('.gantt-name')
    const last = inputs?.[inputs.length - 1]
    last?.focus()
    last?.select()
  }, [tasks.length])

  // Text is placed by pixel, so rows follow the track's real width and the loaded font's metrics.
  useLayoutEffect(() => {
    const el = headRef.current
    if (!el) return
    setTrackW(el.getBoundingClientRect().width)
    const ro = new ResizeObserver(([entry]) => setTrackW(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    document.fonts?.ready.then(() => setFontsReady(true))
  }, [])

  const now = new Date()
  const todayTime = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const thisWeek = parseISODate(weekStart(now)).getTime()
  const times = tasks.flatMap((t) => [parseISODate(t.start).getTime(), parseISODate(t.end).getTime()])
  const rawMin = Math.min(todayTime, ...times)
  const rawMax = Math.max(todayTime + 21 * DAY, ...times)
  const start = parseISODate(weekStart(new Date(rawMin))).getTime()
  const end = start + Math.ceil((rawMax + DAY - start) / (7 * DAY)) * 7 * DAY
  const days = Math.round((end - start) / DAY)
  const weeks = days / 7
  const weekStarts = Array.from({ length: weeks }, (_, i) => start + i * 7 * DAY)
  const pct = (t: number) => ((t - start) / (end - start)) * 100
  const bandStyle: CSSProperties = { left: `${pct(thisWeek)}%`, width: `${100 / weeks}%` }
  // What the plan was anchored to: the start it runs forward from, or the due date it works back from.
  const anchor = list.workback?.start ? `from ${fmtDay(list.workback.start)}` : list.workback?.due ? `due ${fmtDay(list.workback.due)}` : null

  return (
    <>
      {list.workback && (
        <p className="gantt-caption">
          {list.workback.start ? 'Plan for' : 'Workback of'}{' '}
          {board ? (
            <button className="gantt-caption-link" onClick={() => setView({ name: 'list', listId: board.id })}>
              {board.name}
            </button>
          ) : (
            'a board since deleted'
          )}
          {anchor && <>{' · '}{anchor}</>}
          {' · '}working days
        </p>
      )}
      <div className="gantt" ref={bodyRef} style={{ '--weekw': `${100 / weeks}%` } as CSSProperties}>
      <DependencyLines
        tasks={tasks}
        rowYs={rowYs}
        left={linkLeft}
        chartStart={start}
        chartEnd={end}
        trackW={trackW}
      />
      <div className="gantt-row gantt-head" ref={headRef}>
        <span className="gantt-band" style={bandStyle} aria-hidden="true" />
        {weekStarts.map((t, i) => {
          const d = new Date(t)
          const newMonth = i === 0 || d.getMonth() !== new Date(weekStarts[i - 1]).getMonth()
          return (
            <Fragment key={t}>
              {newMonth && (
                <span className="gantt-month" style={{ left: `${pct(t)}%` }}>
                  <span className="long">{d.toLocaleDateString(undefined, { month: 'long' })}</span>
                  <span className="short">{d.toLocaleDateString(undefined, { month: 'short' })}</span>
                </span>
              )}
              <span
                className={'gantt-week' + (t === thisWeek ? ' current' : '')}
                style={{ left: `${pct(t)}%` }}
                title={fmt(t)}
              >
                {d.getDate()}
              </span>
            </Fragment>
          )
        })}
        <span className="gantt-today head" style={{ left: `${pct(todayTime)}%` }} title="Today" aria-hidden="true" />
      </div>
      {tasks.length === 0 && (
        <p className="gantt-empty">No tasks yet. Add one, then drag its bar to schedule it.</p>
      )}
      {tasks.map((t, i) => (
        <GanttRow
          key={t.id}
          listId={list.id}
          task={t}
          index={i}
          chartStart={start}
          chartEnd={end}
          days={days}
          todayTime={todayTime}
          trackW={trackW}
          compact={compact}
          bandStyle={bandStyle}
          waitsFor={(t.dependsOn ?? []).map((id) => nameOf.get(id)).filter((n): n is string => !!n)}
        />
      ))}
      <button
        className="ghost-btn subtle gantt-add"
        onClick={() => {
          focusNew.current = true
          addTask(list.id)
        }}
      >
        + Add task
      </button>
    </div>
    </>
  )
}

/** Freeform notes under the chart, bottom left. */
export function GanttNotes({ list }: { list: List }) {
  const loc: Loc = { kind: 'list', listId: list.id }
  return (
    <section className="gantt-notes">
      <h3 className="gantt-notes-title">Notes &amp; takeaways</h3>
      <ul className="todos">
        {list.items.map((b) => (
          <BlockItem key={b.id} block={b} siblings={list.items} loc={loc} />
        ))}
      </ul>
      <AddBlock loc={loc} defaultType="bullet" placeholder="+ Add a takeaway" />
    </section>
  )
}
