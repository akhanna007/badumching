import { Fragment, useState, type DragEvent, type ReactNode } from 'react'
import type { Block } from '../types'
import { useStore, type BlockRef, type Loc } from '../store'
import { AddBlock, AddLine, BlockItem, DocContext, DRAG_TYPE } from './BlockItem'
import { dayLoad, formatLoad, formatMinutes, totalMinutes } from '../capacity'

/** Where in a container a drop would land: the slot, and the line to draw there, in the container's pixels. */
export interface DropSlot {
  index: number
  top: number
  left: number
  width: number
}

/**
 * The slot under the pointer: the count of top-level rows whose middle is above it. Rows are the
 * container's own list (`.todos`), not the lists nested inside toggles.
 */
function slotAt(container: HTMLElement, y: number): DropSlot | undefined {
  const list = container.querySelector<HTMLElement>('.todos')
  if (!list) return undefined
  const rows = [...list.querySelectorAll<HTMLElement>(':scope > li.block')]
  if (!rows.length) return undefined
  const box = container.getBoundingClientRect()
  const listBox = list.getBoundingClientRect()
  let index = 0
  while (index < rows.length && y > rows[index].getBoundingClientRect().top + rows[index].offsetHeight / 2) index++
  const edge = index < rows.length ? rows[index].getBoundingClientRect().top : rows[rows.length - 1].getBoundingClientRect().bottom
  return {
    index,
    top: edge - box.top - container.clientTop,
    left: listBox.left - box.left - container.clientLeft,
    width: listBox.width,
  }
}

/**
 * Makes a container accept dragged blocks. Dropping between rows puts the block there; dropping on
 * empty space puts it at the end. `slot` is where the next drop would land, for drawing a line.
 */
export function useTodoDrop(to: Loc | undefined) {
  const moveBlock = useStore((s) => s.moveBlock)
  const moveMany = useStore((s) => s.moveMany)
  const clearSelection = useStore((s) => s.clearSelection)
  const [over, setOver] = useState(false)
  const [slot, setSlot] = useState<DropSlot | undefined>(undefined)

  if (!to) return { over: false, slot: undefined, dropProps: {} }

  const dropProps = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setOver(true)
      const next = slotAt(e.currentTarget as HTMLElement, e.clientY)
      setSlot((prev) => (prev?.index === next?.index && prev?.top === next?.top ? prev : next))
    },
    onDragLeave: (e: DragEvent) => {
      // Leaving for one of the container's own children is not leaving.
      if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
      setOver(false)
      setSlot(undefined)
    },
    onDrop: (e: DragEvent) => {
      setOver(false)
      setSlot(undefined)
      const raw = e.dataTransfer.getData(DRAG_TYPE)
      if (!raw) return
      e.preventDefault()
      const index = slotAt(e.currentTarget as HTMLElement, e.clientY)?.index
      const { loc, id, refs } = JSON.parse(raw) as { loc: Loc; id: string; refs?: BlockRef[] }
      if (refs?.length) {
        moveMany(refs, to, index)
        clearSelection()
      } else {
        moveBlock(loc, id, to, index)
      }
    },
  }
  return { over, slot, dropProps }
}

/** The line a drop would land on, drawn inside a `position: relative` container. */
export function DropLine({ slot }: { slot: DropSlot | undefined }) {
  if (!slot) return null
  return <span className="drop-line" style={{ top: slot.top, left: slot.left, width: slot.width }} aria-hidden="true" />
}

interface Props {
  title?: ReactNode
  /** Small secondary text after the title, e.g. "9 items". */
  meta?: string
  /** Month label and day numeral shown at the right of the header. */
  date?: { month: string; day: string }
  hint?: string
  blocks: Block[]
  loc?: Loc // absent → read-only (archive)
  className?: string
  /** A document, not a checklist: new lines are paragraphs, and the page ends in a line to keep writing on. */
  doc?: boolean
  /**
   * Show the hours the day holds: meetings plus estimated to-dos. A number is the day's capacity
   * in minutes and draws the bar against it; null shows the total alone (the weekend).
   */
  capacity?: number | null
}

/**
 * Index of the block a separator should precede, when a day holds both
 * calendar events and to-dos. Events normally lead the list; if an older
 * import left them at the bottom, the rule goes above the first one instead.
 */
function ruleBefore(blocks: Block[]): number {
  let leading = 0
  while (leading < blocks.length && blocks[leading].eventId) leading++
  if (leading > 0) return leading < blocks.length ? leading : -1
  const first = blocks.findIndex((b) => b.eventId)
  return first > 0 ? first : -1
}

export function TodoSection({ title, meta, date, hint, blocks, loc, className, capacity, doc = false }: Props) {
  const { over, slot, dropProps } = useTodoDrop(loc)
  const rule = ruleBefore(blocks)

  // ————— the day's hours —————
  const load = capacity !== undefined ? dayLoad(blocks) : null
  const total = load ? totalMinutes(load) : 0
  const cap = typeof capacity === 'number' ? capacity : null
  const overloaded = load !== null && cap !== null && total > cap
  const loadLabel = !load || !total ? null : overloaded ? `${formatLoad(load)} · ${formatMinutes(total - cap!)} over` : formatLoad(load)
  const loadTitle = load
    ? `${formatMinutes(load.meetings)} in meetings + ${formatMinutes(load.todos)} of to-dos${cap ? `, of ${formatMinutes(cap)}` : ''}` +
      (load.assumed ? `. ~ means ${formatMinutes(load.assumed)} of it is assumed: import meetings again for real lengths.` : '')
    : undefined

  return (
    <section
      className={'day-card' + (className ? ` ${className}` : '') + (over ? ' drag-over' : '')}
      onClick={(e) => {
        // Click anywhere empty in the card → start adding an item. A drag that selected text is not
        // that click, and neither is one that started on one line and ended on another.
        if (!loc) return
        const target = e.target as HTMLElement
        if (target.closest('.block, .todos, button, input, [contenteditable="true"]')) return
        if (!window.getSelection()?.isCollapsed) return
        e.currentTarget.querySelector<HTMLElement>('.add-input, .add-line')?.focus()
      }}
      {...dropProps}
    >
      {(title !== undefined || meta || date) && (
        <header className="day-head">
          <div className="day-title">
            <span className="day-name">{title}</span>
            {meta && <span className="day-meta">{meta}</span>}
            {loadLabel && (
              <span className={'day-meta day-load-label' + (overloaded ? ' over' : '')} title={loadTitle}>
                {loadLabel}
              </span>
            )}
          </div>
          {date && (
            <span className="day-date">
              <span className="day-month">{date.month}</span>
              <span className="day-num">{date.day}</span>
            </span>
          )}
        </header>
      )}
      {hint && blocks.length === 0 && <p className="day-hint">{hint}</p>}
      <DocContext.Provider value={doc}>
        <ul className="todos">
          {blocks.map((b, i) => (
            <Fragment key={b.id}>
              {i === rule && <li className="todos-rule" role="separator" aria-label="To-dos" />}
              <BlockItem block={b} siblings={blocks} loc={loc} />
            </Fragment>
          ))}
        </ul>
        {loc &&
          (doc ? (
            <AddLine loc={loc} placeholder={blocks.length ? '' : 'Start writing, or type / for a list, heading or to-do'} />
          ) : (
            <AddBlock loc={loc} />
          ))}
      </DocContext.Provider>
      <DropLine slot={slot} />
    </section>
  )
}
