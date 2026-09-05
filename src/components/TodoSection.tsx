import { Fragment, useState, type DragEvent, type ReactNode } from 'react'
import type { Block } from '../types'
import { useStore, type BlockRef, type Loc } from '../store'
import { AddBlock, BlockItem, DRAG_TYPE } from './BlockItem'

export function useTodoDrop(to: Loc | undefined) {
  const moveBlock = useStore((s) => s.moveBlock)
  const moveMany = useStore((s) => s.moveMany)
  const clearSelection = useStore((s) => s.clearSelection)
  const [over, setOver] = useState(false)

  if (!to) return { over: false, dropProps: {} }

  const dropProps = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setOver(true)
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      setOver(false)
      const raw = e.dataTransfer.getData(DRAG_TYPE)
      if (!raw) return
      e.preventDefault()
      const { loc, id, refs } = JSON.parse(raw) as { loc: Loc; id: string; refs?: BlockRef[] }
      if (refs?.length) {
        moveMany(refs, to)
        clearSelection()
      } else {
        moveBlock(loc, id, to)
      }
    },
  }
  return { over, dropProps }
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

export function TodoSection({ title, meta, date, hint, blocks, loc, className }: Props) {
  const { over, dropProps } = useTodoDrop(loc)
  const rule = ruleBefore(blocks)

  return (
    <section
      className={'day-card' + (className ? ` ${className}` : '') + (over ? ' drag-over' : '')}
      onClick={(e) => {
        // Click anywhere empty in the card → start adding an item.
        if (!loc) return
        const target = e.target as HTMLElement
        if (target.closest('.block, button, input, [contenteditable="true"]')) return
        e.currentTarget.querySelector<HTMLInputElement>('.add-input')?.focus()
      }}
      {...dropProps}
    >
      {(title !== undefined || meta || date) && (
        <header className="day-head">
          <div className="day-title">
            <span className="day-name">{title}</span>
            {meta && <span className="day-meta">{meta}</span>}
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
      <ul className="todos">
        {blocks.map((b, i) => (
          <Fragment key={b.id}>
            {i === rule && <li className="todos-rule" role="separator" aria-label="To-dos" />}
            <BlockItem block={b} siblings={blocks} loc={loc} />
          </Fragment>
        ))}
      </ul>
      {loc && <AddBlock loc={loc} />}
    </section>
  )
}
