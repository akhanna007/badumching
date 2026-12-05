import { Fragment, useState, type DragEvent, type ReactNode } from 'react'
import type { Block } from '../types'
import { findBlock, useStore, type BlockRef, type Loc } from '../store'
import { AddBlock, AddLine, BlockItem, DocContext, DRAG_TYPE, dragGrab } from './BlockItem'
import { dayLoad, formatLoad, formatMinutes, totalMinutes } from '../capacity'
import { DayProgress } from './DayProgress'

/**
 * Where in a container a drop would land: the slot (and the block whose children it is in, when
 * nested), and the line to draw there, in the container's pixels.
 */
export interface DropSlot {
  index: number
  parentId?: string
  top: number
  left: number
  width: number
}

/** How far each level of nesting sits in from the one above (`.nest-children` margin + padding). */
const INDENT = 23

interface Row {
  li: HTMLElement
  id: string
  depth: number
  /** The row's own line, without whatever is nested under it. */
  line: DOMRect
  /** Ancestor rows from the top level down to this one. */
  chain: HTMLElement[]
}

const rowRef = (li: HTMLElement) => JSON.parse(li.dataset.ref!) as BlockRef

/** Every row of a list in reading order, nested ones included, with where each sits. */
function rowsOf(list: HTMLElement, nested: boolean): Row[] {
  const lis = nested
    ? [...list.querySelectorAll<HTMLElement>('li.block[data-ref]')]
    : [...list.querySelectorAll<HTMLElement>(':scope > li.block[data-ref]')]
  return lis.map((li) => {
    const chain: HTMLElement[] = []
    for (let el: HTMLElement | null = li; el && list.contains(el); el = el.parentElement?.closest<HTMLElement>('li.block[data-ref]') ?? null) {
      chain.unshift(el)
    }
    const line = (li.querySelector<HTMLElement>(':scope > .block-row') ?? li).getBoundingClientRect()
    return { li, id: rowRef(li).id, depth: chain.length - 1, line, chain }
  })
}

/** The rows beside one, in order. */
const siblingRows = (li: HTMLElement) =>
  [...(li.parentElement?.children ?? [])].filter((el): el is HTMLElement => el.matches('li.block[data-ref]'))

/**
 * The slot under the pointer. Flat lists count the top-level rows whose middle is above it. With
 * `nested`, the pointer's height picks the row above, and how far right the dragged row now sits
 * picks how deep it goes: level with that row, further out, or in under it as its first child.
 */
function slotAt(container: HTMLElement, x: number, y: number, nested: boolean): DropSlot | undefined {
  const list = container.querySelector<HTMLElement>('.todos')
  if (!list) return undefined
  const rows = rowsOf(list, nested)
  if (!rows.length) return undefined
  const box = container.getBoundingClientRect()
  const listBox = list.getBoundingClientRect()
  let i = 0
  while (i < rows.length && y > rows[i].line.top + rows[i].line.height / 2) i++
  const above = rows[i - 1]
  const below = rows[i]
  const at = (edge: number, depth: number, index: number, parentId?: string): DropSlot => ({
    index,
    parentId,
    top: edge - box.top - container.clientTop,
    left: listBox.left + depth * INDENT - box.left - container.clientLeft,
    width: listBox.width - depth * INDENT,
  })
  if (!nested || !above) return at(below ? below.line.top : above.li.getBoundingClientRect().bottom, 0, nested ? 0 : i)
  const min = below ? below.depth : 0
  const max = above.depth + 1
  const wanted = Math.round((x - dragGrab.dx - listBox.left) / INDENT)
  const depth = Math.max(min, Math.min(max, wanted))
  if (depth === max) return at(above.line.bottom, depth, 0, above.id)
  // Level with an ancestor of the row above (or that row itself): right after it, among its siblings.
  const level = above.chain[depth]
  const parent = depth > 0 ? rowRef(above.chain[depth - 1]).id : undefined
  return at(level.getBoundingClientRect().bottom, depth, siblingRows(level).indexOf(level) + 1, parent)
}

/**
 * Makes a container accept dragged blocks. Dropping between rows puts the block there; dropping on
 * empty space puts it at the end; with `nested`, dragging out to the right under a row puts the
 * block inside it. `slot` is where the next drop would land, for drawing a line.
 */
export interface DropOptions {
  /** Changes each dropped block as it lands, in the same undo step as the move. */
  patch?: (block: Block, ref: BlockRef) => Partial<Block>
  /**
   * Turns the slot's row index into an index in the destination, when the rows shown are only some of
   * the destination's blocks (a lane showing one stage). Undefined puts the block at the end.
   */
  mapIndex?: (rowIndex: number) => number | undefined
  /** Turns a drop away when any of the blocks being dropped is not welcome here (a calendar onto one of its own days). */
  accept?: (block: Block) => boolean
}

/**
 * True when the pointer is over a drop zone nested inside this one (a calendar's day on a page):
 * that zone takes the drop, and this one shows nothing.
 */
const inNestedZone = (e: DragEvent): boolean => {
  const zone = (e.target as HTMLElement).closest('[data-drop]')
  return !!zone && zone !== e.currentTarget
}

export function useTodoDrop(to: Loc | undefined, nested = false, options: DropOptions = {}) {
  const moveMany = useStore((s) => s.moveMany)
  const clearSelection = useStore((s) => s.clearSelection)
  const [over, setOver] = useState(false)
  const [slot, setSlot] = useState<DropSlot | undefined>(undefined)

  if (!to) return { over: false, slot: undefined, dropProps: {} }

  const dropProps = {
    'data-drop': '',
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
      if (inNestedZone(e)) {
        setOver(false)
        setSlot(undefined)
        return
      }
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setOver(true)
      const next = slotAt(e.currentTarget as HTMLElement, e.clientX, e.clientY, nested)
      setSlot((prev) =>
        prev?.index === next?.index && prev?.parentId === next?.parentId && prev?.top === next?.top && prev?.left === next?.left
          ? prev
          : next,
      )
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
      if (!raw || inNestedZone(e)) return
      e.preventDefault()
      const target = slotAt(e.currentTarget as HTMLElement, e.clientX, e.clientY, nested)
      const { loc, id, parentId, refs } = JSON.parse(raw) as { loc: Loc; id: string; parentId?: string; refs?: BlockRef[] }
      const moving = refs?.length ? refs : [{ loc, id, parentId }]
      if (options.accept) {
        const { data } = useStore.getState()
        if (!moving.every((r) => options.accept!(findBlock(data, r) ?? { id: r.id, type: 'text', text: '' }))) return
      }
      const index = target && options.mapIndex ? options.mapIndex(target.index) : target?.index
      moveMany(moving, to, index, target?.parentId, options.patch)
      if (refs?.length) clearSelection()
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
  const { over, slot, dropProps } = useTodoDrop(loc, true)
  const rule = ruleBefore(blocks)

  // ————— the day's hours —————
  const load = capacity !== undefined ? dayLoad(blocks) : null
  const total = load ? totalMinutes(load) : 0
  const cap = typeof capacity === 'number' ? capacity : null
  const loadLabel = !load || !total ? null : formatLoad(load)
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
            <span className="day-name" role="heading" aria-level={2}>
              {title}
            </span>
            {meta && <span className="day-meta">{meta}</span>}
            {loadLabel && (
              <span className="day-meta day-load-label" title={loadTitle}>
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
      {loc?.kind === 'day' && <DayProgress blocks={blocks} />}
      {hint && blocks.length === 0 && <p className="day-hint">{hint}</p>}
      <DocContext value={doc}>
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
      </DocContext>
      <DropLine slot={slot} />
    </section>
  )
}
