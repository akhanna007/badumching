import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Block } from '../types'
import { WEEKDAYS } from '../types'
import { findBlock, siblingsOf, useStore, type Loc } from '../store'
import { TYPE_OPTIONS } from './BlockItem'
import { serializeBlocks } from '../paste'

/** True while something is being typed into: keys and the clipboard belong to it, not the selection. */
function typingSomewhere(): boolean {
  const el = document.activeElement as HTMLElement | null
  return !!el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')
}

interface Target {
  label: string
  loc: Loc
  group: string
}

/** Floating actions for the blocks currently selected: check off, move, turn into, delete. */
export function SelectionBar() {
  const selected = useStore((s) => s.selected)
  const data = useStore((s) => s.data)
  const setDoneMany = useStore((s) => s.setDoneMany)
  const deleteMany = useStore((s) => s.deleteMany)
  const moveMany = useStore((s) => s.moveMany)
  const notify = useStore((s) => s.notify)
  const convertMany = useStore((s) => s.convertMany)
  const clearSelection = useStore((s) => s.clearSelection)
  const selectRange = useStore((s) => s.selectRange)
  const setSelection = useStore((s) => s.setSelection)
  const indentMany = useStore((s) => s.indentMany)
  const outdentMany = useStore((s) => s.outdentMany)
  const [menu, setMenu] = useState<'move' | 'type' | null>(null)

  // With nothing selected there is no bar, and its menu does not wait open for the next selection.
  if (!selected.length && menu !== null) setMenu(null)

  // Delete or Backspace removes the selection, Tab and ⇧Tab nest it and lift it out, and ⇧↓ / ⇧↑
  // grow or shrink it a line at a time, as long as nothing is being typed into.
  useEffect(() => {
    if (!selected.length) return
    const onKey = (e: KeyboardEvent) => {
      if (typingSomewhere()) return
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        deleteMany(selected)
        clearSelection()
        return
      }
      if (e.key === 'Tab') {
        e.preventDefault()
        if (e.shiftKey) outdentMany(selected)
        else indentMany(selected)
        return
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.shiftKey) {
        e.preventDefault()
        const last = selected[selected.length - 1]
        const sibs = siblingsOf(data, last)
        const i = sibs.findIndex((b) => b.id === last.id)
        const next = sibs[i + (e.key === 'ArrowDown' ? 1 : -1)]
        if (!next) return
        // Stepping back over a selected line lets it go; stepping onto a new one takes it.
        if (selected.some((r) => r.id === next.id)) setSelection(selected.filter((r) => r.id !== last.id))
        else selectRange({ id: next.id, loc: last.loc, parentId: last.parentId })
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selected, data, deleteMany, clearSelection, selectRange, setSelection, indentMany, outdentMany])

  // ⌘C / ⌘X take the selected lines with them, unless text is selected inside one.
  useEffect(() => {
    if (!selected.length) return
    const onCopy = (e: ClipboardEvent) => {
      if (typingSomewhere() && !window.getSelection()?.isCollapsed) return
      const blocks = selected.map((r) => findBlock(data, r)).filter((b): b is Block => !!b)
      if (!blocks.length || !e.clipboardData) return
      const { html, text } = serializeBlocks(blocks)
      e.clipboardData.setData('text/html', html)
      e.clipboardData.setData('text/plain', text)
      e.preventDefault()
      if (e.type === 'cut') {
        deleteMany(selected)
        clearSelection()
      }
    }
    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCopy)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCopy)
    }
  }, [selected, data, deleteMany, clearSelection])

  if (!selected.length) return null

  const todos = selected
    .map((r) => findBlock(data, r))
    .filter((b): b is Block => !!b && b.type === 'todo')
  const allDone = todos.length > 0 && todos.every((b) => b.done)

  const targets: Target[] = [
    // Notes first: the week's parking spot is where things go unless a day is picked.
    { label: 'Notes', loc: { kind: 'day', day: 'notes' }, group: 'This week' },
    ...WEEKDAYS.map((w) => ({ label: w.label, loc: { kind: 'day', day: w.key } as Loc, group: 'This week' })),
    { label: 'Weekend', loc: { kind: 'day', day: 'weekend' }, group: 'This week' },
    ...data.lists.flatMap((l): Target[] => {
      if (l.kind === 'journal' || l.kind === 'gantt') return []
      if (l.kind === 'board') {
        const col = l.columns?.[0]
        return col ? [{ label: l.name, loc: { kind: 'column', listId: l.id, columnId: col.id }, group: 'Pages' }] : []
      }
      return [{ label: l.name, loc: { kind: 'list', listId: l.id }, group: 'Pages' }]
    }),
  ]
  const groups = [...new Set(targets.map((t) => t.group))]

  // The rows leave this view, so the toast says where they went and offers the way back.
  const move = (to: Loc, label: string) => {
    const n = selected.length
    moveMany(selected, to)
    clearSelection()
    notify(n === 1 ? `Moved to ${label}` : `Moved ${n} items to ${label}`)
  }

  return createPortal(
    <div className="select-bar" role="toolbar" aria-label="Selected items">
      <span className="select-count">
        {selected.length} selected
      </span>
      {todos.length > 0 && (
        <button onClick={() => setDoneMany(selected, !allDone)}>{allDone ? 'Uncheck' : 'Check off'}</button>
      )}
      <div className="select-menu-wrap">
        <button className={menu === 'move' ? 'open' : ''} onClick={() => setMenu(menu === 'move' ? null : 'move')}>
          Move to…
        </button>
        {menu === 'move' && (
          <div className="select-menu">
            {groups.map((g) => (
              <div key={g}>
                <div className="menu-label">{g}</div>
                {targets
                  .filter((t) => t.group === g)
                  .map((t) => (
                    <button key={t.label + g} onClick={() => move(t.loc, t.label)}>
                      {t.label}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="select-menu-wrap">
        <button className={menu === 'type' ? 'open' : ''} onClick={() => setMenu(menu === 'type' ? null : 'type')}>
          Turn into…
        </button>
        {menu === 'type' && (
          <div className="select-menu">
            {TYPE_OPTIONS.map((o) => (
              <button
                key={o.type}
                onClick={() => {
                  convertMany(selected, o.type)
                  setMenu(null)
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        className="danger"
        onClick={() => {
          deleteMany(selected)
          clearSelection()
        }}
      >
        Delete
      </button>
      <button className="dismiss" title="Clear selection (Esc)" aria-label="Clear selection" onClick={clearSelection}>
        ×
      </button>
    </div>,
    document.body,
  )
}
