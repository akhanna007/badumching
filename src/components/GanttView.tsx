import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { GanttTask, List } from '../types'
import { TASK_HUES, useStore, type Loc } from '../store'
import { parseISODate, toISODate, weekStart } from '../week'
import { AddBlock, BlockItem } from './BlockItem'

const DAY = 86_400_000

const fmt = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

type DragMode = 'move' | 'start' | 'end'

function DatePopover({
  listId,
  task,
  onClose,
}: {
  listId: string
  task: GanttTask
  onClose: () => void
}) {
  const updateTask = useStore((s) => s.updateTask)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.date-pop, .gantt-dates')) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') onClose()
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
    <div className="date-pop" role="dialog" aria-label={`Dates for ${task.name || 'task'}`}>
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
  trackStyle: CSSProperties
}

function GanttRow({
  listId,
  task,
  index,
  chartStart,
  chartEnd,
  days,
  todayTime,
  trackStyle,
}: RowProps) {
  const updateTask = useStore((s) => s.updateTask)
  const deleteTask = useStore((s) => s.deleteTask)
  const [editing, setEditing] = useState(false)
  const [drag, setDrag] = useState<{ mode: DragMode; delta: number } | null>(null)
  const dragRef = useRef<{ mode: DragMode; originX: number; pxPerDay: number; delta: number } | null>(null)
  const datesRef = useRef<HTMLButtonElement>(null)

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
    ev.preventDefault()
    ev.stopPropagation()
    const track = ev.currentTarget.closest('.gantt-track')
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
    }
    setDrag(null)
  }

  const closeDates = () => {
    setEditing(false)
    datesRef.current?.focus()
  }

  const [from, to] = TASK_HUES[(task.hue ?? index) % TASK_HUES.length]

  return (
    <div
      className="gantt-row"
      style={{ '--row-a': from, '--row-b': to, animationDelay: `${index * 45}ms` } as CSSProperties}
    >
      <div className="gantt-side">
        <span className="gantt-swatch" aria-hidden="true" />
        <input
          className="gantt-name"
          value={task.name}
          placeholder="Task name"
          aria-label="Task name"
          onChange={(ev) => updateTask(listId, task.id, { name: ev.target.value })}
          onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
        />
        <span className="gantt-dates-wrap">
          <button
            ref={datesRef}
            className={'gantt-dates' + (drag ? ' live' : '')}
            title="Change dates"
            aria-expanded={editing}
            onClick={() => setEditing((o) => !o)}
          >
            {fmt(s)} – {fmt(e)}
          </button>
          {editing && <DatePopover listId={listId} task={task} onClose={closeDates} />}
        </span>
        <button
          className="remove gantt-remove"
          aria-label={`Delete ${task.name || 'task'}`}
          onClick={() => deleteTask(listId, task.id)}
        >
          ×
        </button>
      </div>
      <div className="gantt-track" style={trackStyle}>
        <span
          className={'gantt-bar' + (drag ? ' dragging' : '')}
          style={{
            left: `${pct(s)}%`,
            width: `${pct(e + DAY) - pct(s)}%`,
            animationDelay: `${120 + index * 70}ms`,
          }}
          aria-hidden="true"
          onPointerDown={beginDrag('move')}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <i className="gantt-handle left" onPointerDown={beginDrag('start')} />
          <i className="gantt-handle right" onPointerDown={beginDrag('end')} />
        </span>
        <span className="gantt-today" style={{ left: `${pct(todayTime)}%` }} />
      </div>
    </div>
  )
}

/** Task rows with editable ranges, draggable bars on a weekly grid, and a today line. */
export function GanttBody({ list }: { list: List }) {
  const addTask = useStore((s) => s.addTask)
  const ensureTaskHues = useStore((s) => s.ensureTaskHues)
  const tasks = list.tasks ?? []
  const bodyRef = useRef<HTMLDivElement>(null)
  const focusNew = useRef(false)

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

  const now = new Date()
  const todayTime = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const times = tasks.flatMap((t) => [parseISODate(t.start).getTime(), parseISODate(t.end).getTime()])
  const rawMin = Math.min(todayTime, ...times)
  const rawMax = Math.max(todayTime + 21 * DAY, ...times)
  const start = parseISODate(weekStart(new Date(rawMin))).getTime()
  const end = start + Math.ceil((rawMax + DAY - start) / (7 * DAY)) * 7 * DAY
  const days = Math.round((end - start) / DAY)
  const weeks = days / 7
  const trackStyle = { '--weekw': `${100 / weeks}%` } as CSSProperties
  const pct = (t: number) => ((t - start) / (end - start)) * 100

  return (
    <div className="gantt" ref={bodyRef}>
      <div className="gantt-row gantt-head">
        <div className="gantt-side" />
        <div className="gantt-track head">
          {Array.from({ length: weeks }, (_, i) => {
            const t = start + i * 7 * DAY
            return (
              <span key={i} className="gantt-week" style={{ left: `${pct(t)}%` }}>
                {fmt(t)}
              </span>
            )
          })}
          <span className="gantt-today head" style={{ left: `${pct(todayTime)}%` }} title="Today" aria-hidden="true" />
        </div>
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
          trackStyle={trackStyle}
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
