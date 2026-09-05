import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore, type BlockRef } from '../store'

/** Things outside a to-do that a drag-select must not start on: they have their own mouse behaviour. */
const OWN_MOUSE =
  'button, input, textarea, select, a, [contenteditable="true"], .cover, .select-bar, .fmt-bar, ' +
  '.slash-menu, .modal-overlay, .kind-gantt, .sidebar'

/** Parts of a to-do row that keep their own behaviour even when a drag starts there. */
const ROW_OWN_MOUSE = '.block-row.selected, .grip, .check, button, a, .slash-menu'

/** How far the mouse moves before a press on empty space becomes a drag-select (px). */
const THRESHOLD = 4

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Drag-to-select: press on empty space in the main area and drag a box; every to-do the
 * box touches joins the selection (⇧ or ⌘ held: added to the current selection).
 */
export function Marquee() {
  const [box, setBox] = useState<Box | null>(null)

  useEffect(() => {
    let origin: { x: number; y: number } | null = null
    let active = false
    let base: BlockRef[] = []

    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement
      if (!target.closest('.content')) return
      const block = target.closest('.block')
      if (block) {
        // On a to-do: a selected row is picked up as a group, the handle and buttons do their own
        // thing, and a row being edited keeps native text selection. Any other press can start a box.
        if (target.closest(ROW_OWN_MOUSE)) return
        const editor = block.querySelector<HTMLElement>(':scope > .block-row > .block-text')
        if (editor && document.activeElement === editor) return
      } else if (target.closest(OWN_MOUSE)) {
        return
      }
      origin = { x: e.clientX, y: e.clientY }
      base = e.shiftKey || e.metaKey || e.ctrlKey ? useStore.getState().selected : []
    }

    const onMove = (e: MouseEvent) => {
      if (!origin) return
      const dx = e.clientX - origin.x
      const dy = e.clientY - origin.y
      if (!active) {
        if (Math.hypot(dx, dy) < THRESHOLD) return
        active = true
        document.body.classList.add('marquee-active')
        // The press may have put a caret in a to-do; this is a box, not an edit.
        const focused = document.activeElement as HTMLElement | null
        if (focused?.isContentEditable) focused.blur()
        window.getSelection()?.removeAllRanges()
      }
      const next: Box = {
        x: Math.min(origin.x, e.clientX),
        y: Math.min(origin.y, e.clientY),
        w: Math.abs(dx),
        h: Math.abs(dy),
      }
      setBox(next)

      const hits: BlockRef[] = []
      document.querySelectorAll<HTMLElement>('li.block[data-ref]').forEach((li) => {
        const row = li.querySelector<HTMLElement>(':scope > .block-row')
        if (!row) return
        const r = row.getBoundingClientRect()
        const outside = r.right < next.x || r.left > next.x + next.w || r.bottom < next.y || r.top > next.y + next.h
        if (!outside) hits.push(JSON.parse(li.dataset.ref!) as BlockRef)
      })
      const have = new Set(base.map((r) => r.id))
      useStore.getState().setSelection([...base, ...hits.filter((r) => !have.has(r.id))])
    }

    const onUp = () => {
      if (active) {
        // The click that follows a drag would tell a card "add an item"; swallow it once.
        const swallow = (ev: MouseEvent) => {
          ev.stopPropagation()
          ev.preventDefault()
        }
        document.addEventListener('click', swallow, { capture: true, once: true })
        setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 0)
      }
      origin = null
      active = false
      setBox(null)
      document.body.classList.remove('marquee-active')
    }

    document.addEventListener('mousedown', onDown)
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
  }, [])

  if (!box) return null
  return createPortal(
    <div className="marquee" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />,
    document.body,
  )
}
