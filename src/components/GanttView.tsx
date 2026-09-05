import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { GanttTask, List } from '../types'
import { useStore, type Loc } from '../store'
import { parseISODate, toISODate, weekStart } from '../week'
import { AddBlock, BlockItem } from './BlockItem'

const DAY = 86_400_000

const fmt = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

type DragMode = 'move' | 'start' | 'end'

// Gradient pairs cycled per row so each task reads at a glance.
const ROW_GRADIENTS: [string, string][] = [
  ['#5b5bd6', '#8b5cf6'],
  ['#12a594', '#30a46c'],
  ['#d97706', '#e5484d'],
  ['#e93d82', '#8b5cf6'],
  ['#3b82f6', '#12a594'],
  ['#8b5cf6', '#e93d82'],
]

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

  return (
    <div className="date-pop">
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
        <span className="date-pop-len">{nights + 1}d</span>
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

function GanttRow({ listId, task, index, chartStart, chartEnd, days, todayTime, trackStyle }: RowProps) {
  const updateTask = useStore((s) => s.updateTask)
  const deleteTask = useStore((s) => s.deleteTask)
  const [editing, setEditing] = useState(false)
  const [drag, setDrag] = useState<{ mode: DragMode; delta: number } | null>(null)
  const dragRef = useRef<{ mode: DragMode; originX: number; pxPerDay: number } | null>(null)

  const s0 = parseISODate(task.start).getTime()
  const e0 = parseISODate(task.end).getTime()

  // Preview range while dragging; falls back to the stored range.
  let s = s0
  let e = e0
  if (drag) {
    const d = drag.delta * DAY
    if (drag.mode === 'move') {
      s += d
      e += d
    } else if (drag.mode === 'start') {
      s = Math.min(s0 + d, e0)
    } else {
      e = Math.max(e0 + d, s0)
    }
  }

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
    }
    ev.currentTarget.setPointerCapture(ev.pointerId)
    setDrag({ mode, delta: 0 })
  }

  const onPointerMove = (ev: PointerEvent<HTMLElement>) => {
    const d = dragRef.current
    if (!d) return
    setDrag({ mode: d.mode, delta: Math.round((ev.clientX - d.originX) / d.pxPerDay) })
  }

  const onPointerUp = () => {
    if (!dragRef.current) return
    dragRef.current = null
    if (drag && drag.delta !== 0) {
      updateTask(listId, task.id, { start: toISODate(new Date(s)), end: toISODate(new Date(e)) })
    }
    setDrag(null)
  }

  const [from, to] = ROW_GRADIENTS[index % ROW_GRADIENTS.length]

  return (
    <div
      className="gantt-row"
      style={{ '--row-a': from, '--row-b': to, animationDelay: `${index * 45}ms` } as CSSProperties}
    >
      <div className="gantt-side">
        <span className="gantt-swatch" />
        <input
          className="gantt-name"
          value={task.name}
          aria-label="Task name"
          onChange={(ev) => updateTask(listId, task.id, { name: ev.target.value })}
          onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
        />
        <span className="gantt-dates-wrap">
          <button
            className={'gantt-dates' + (drag ? ' live' : '')}
            title="Change dates"
            onClick={() => setEditing((o) => !o)}
          >
            {fmt(s)} – {fmt(e)}
          </button>
          {editing && <DatePopover listId={listId} task={task} onClose={() => setEditing(false)} />}
        </span>
        <button
          className="remove gantt-remove"
          aria-label="Delete task"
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
          onPointerDown={beginDrag('move')}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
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
  const tasks = list.tasks ?? []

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

  return (
    <div className="gantt">
      <div className="gantt-row gantt-head">
        <div className="gantt-side" />
        <div className="gantt-track head">
          {Array.from({ length: weeks }, (_, i) => {
            const t = start + i * 7 * DAY
            return (
              <span key={i} className="gantt-week" style={{ left: `${((t - start) / (end - start)) * 100}%` }}>
                {fmt(t)}
              </span>
            )
          })}
        </div>
      </div>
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
      <button className="ghost-btn gantt-add" onClick={() => addTask(list.id)}>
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
