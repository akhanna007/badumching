import { useState, type CSSProperties } from 'react'
import type { Block, DayKey } from '../types'
import { useStore, type Loc } from '../store'
import { goalHue, weekLinks } from '../goals'
import { isEnter } from '../keys'

const DAY_SHORT: Record<DayKey, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  weekend: 'Wknd',
  notes: 'Notes',
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * What sits under a goal's name on the goals page: this week's planned items that serve it
 * (checkable, and a click on one opens the week there). The goal's own list, the items not yet on
 * a day, are its nested blocks, rendered after this.
 */
export function GoalBody({ block }: { block: Block }) {
  const week = useStore((s) => s.data.week)
  const updateBlock = useStore((s) => s.updateBlock)
  const setView = useStore((s) => s.setView)
  const setFocus = useStore((s) => s.setFocus)
  const links = weekLinks(week, block.id)

  return (
    <div className="goal-body" style={{ '--goal': goalHue(block) } as CSSProperties}>
      {links.length > 0 ? (
        <ul className="goal-links" aria-label="On the week">
          {links.map((l) => (
            <li key={l.block.id} className={'goal-link' + (l.block.done ? ' done' : '')}>
              <span className="goal-link-day">{DAY_SHORT[l.day]}</span>
              {l.block.type === 'todo' && (
                <button
                  className="check"
                  aria-label={l.block.done ? 'Mark not done' : 'Mark done'}
                  onClick={() => updateBlock({ kind: 'day', day: l.day }, l.block.id, { done: !l.block.done }, l.parentId)}
                >
                  {l.block.done && (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                      <path d="M1.5 5.5L4 8l4.5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </button>
              )}
              <span
                className="goal-link-text"
                title="Open on the week"
                dangerouslySetInnerHTML={{ __html: l.block.text }}
                onClick={() => {
                  setView({ name: 'week' })
                  setFocus(l.block.id)
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="goal-empty">Nothing on the week yet.</p>
      )}
    </div>
  )
}

/**
 * The line under a goal's own items. What is typed here stays with the goal, linked to it, until
 * it is moved onto a day by hand: nothing reaches the week on its own.
 */
export function GoalAdd({ block, loc }: { block: Block; loc: Loc }) {
  const addBlock = useStore((s) => s.addBlock)
  const [draft, setDraft] = useState('')
  return (
    <input
      className="add-input goal-add"
      placeholder="+ Add under this goal"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (!isEnter(e) || !draft.trim()) return
        addBlock(loc, esc(draft.trim()), 'todo', block.id, { goalId: block.id })
        setDraft('')
      }}
    />
  )
}
