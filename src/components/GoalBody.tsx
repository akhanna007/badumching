import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Block, DayKey } from '../types'
import { useStore, type Loc } from '../store'
import { goalHue, weekLinks } from '../goals'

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
 * What sits under a goal's name on the goals page: the line on why it matters, this week's items
 * that serve it (checkable, and a click on one opens the week there), and a way to add another.
 */
export function GoalBody({ block, loc, parentId }: { block: Block; loc: Loc; parentId?: string }) {
  const week = useStore((s) => s.data.week)
  const updateBlock = useStore((s) => s.updateBlock)
  const addBlock = useStore((s) => s.addBlock)
  const setView = useStore((s) => s.setView)
  const setFocus = useStore((s) => s.setFocus)
  const whyRef = useRef<HTMLParagraphElement>(null)
  const [draft, setDraft] = useState('')
  const links = weekLinks(week, block.id)
  const why = block.why ?? ''

  // The line owns its text while focused; store changes (sync, undo) land once it is not.
  useLayoutEffect(() => {
    const el = whyRef.current
    if (el && document.activeElement !== el && el.textContent !== why) el.textContent = why
  }, [why])

  return (
    <div className="goal-body" style={{ '--goal': goalHue(block) } as CSSProperties}>
      <p
        ref={whyRef}
        className="goal-why"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Why this goal matters"
        data-placeholder="Why this matters…"
        spellCheck
        onInput={(e) => updateBlock(loc, block.id, { why: e.currentTarget.textContent ?? '' }, parentId)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
        onBlur={(e) => {
          const clean = (e.currentTarget.textContent ?? '').replace(/\s+/g, ' ').trim()
          if (e.currentTarget.textContent !== clean) e.currentTarget.textContent = clean
          updateBlock(loc, block.id, { why: clean || undefined }, parentId)
        }}
        onPaste={(e) => {
          e.preventDefault()
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' '))
        }}
      />
      {links.length > 0 ? (
        <ul className="goal-links">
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
      <input
        className="add-input goal-add"
        placeholder="+ Add for this goal"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !draft.trim()) return
          // New work for a goal lands in Notes, the week's triage spot, already linked.
          addBlock({ kind: 'day', day: 'notes' }, esc(draft.trim()), 'todo', undefined, { goalId: block.id })
          setDraft('')
        }}
      />
    </div>
  )
}
