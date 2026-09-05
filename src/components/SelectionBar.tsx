import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Block } from '../types'
import { WEEKDAYS } from '../types'
import { findBlock, useStore, type Loc } from '../store'
import { TYPE_OPTIONS } from './BlockItem'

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
  const convertMany = useStore((s) => s.convertMany)
  const clearSelection = useStore((s) => s.clearSelection)
  const [menu, setMenu] = useState<'move' | 'type' | null>(null)

  useEffect(() => {
    if (!selected.length) setMenu(null)
  }, [selected.length])

  // Delete or Backspace removes the selection, as long as nothing is being typed into.
  useEffect(() => {
    if (!selected.length) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Backspace' && e.key !== 'Delete') return
      const el = document.activeElement as HTMLElement | null
      if (el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return
      e.preventDefault()
      deleteMany(selected)
      clearSelection()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selected, deleteMany, clearSelection])

  if (!selected.length) return null

  const todos = selected
    .map((r) => findBlock(data, r))
    .filter((b): b is Block => !!b && b.type === 'todo')
  const allDone = todos.length > 0 && todos.every((b) => b.done)

  const targets: Target[] = [
    ...WEEKDAYS.map((w) => ({ label: w.label, loc: { kind: 'day', day: w.key } as Loc, group: 'This week' })),
    { label: 'Weekend', loc: { kind: 'day', day: 'weekend' }, group: 'This week' },
    { label: 'Notes', loc: { kind: 'day', day: 'notes' }, group: 'This week' },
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

  const move = (to: Loc) => {
    moveMany(selected, to)
    clearSelection()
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
                    <button key={t.label + g} onClick={() => move(t.loc)}>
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
