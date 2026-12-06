import { useState, type CSSProperties } from 'react'
import { newBlock, useStore } from '../store'
import { toISODate } from '../week'
import type { List } from '../types'
import { addDays, hasAnswers, longDate, recentDays, streak, tomorrowLines, tomorrowTarget } from '../checkin'
import './CheckinView.css'

/** Bright, flat colours for the question cards, in order. */
const HUES = ['#e2552e', '#2f5bea', '#14a38b', '#7c3aed', '#d97706', '#db2777']
const hue = (i: number) => ({ '--q': HUES[i % HUES.length] }) as CSSProperties

const PAST_SHOWN = 7

/** A daily check-in page: today's questions on one page, a streak, and past check-ins below. */
export function CheckinBody({ list }: { list: List }) {
  const today = toISODate(new Date())
  const [date, setDate] = useState(today)
  const [editing, setEditing] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [added, setAdded] = useState<string | null>(null)
  // Open on a new page; decided once, so it doesn't snap shut mid-way through the first answer.
  const [whyOpen] = useState(() => (list.checkins ?? []).length === 0)
  const weekStart = useStore((s) => s.data.week.start)
  const setAnswer = useStore((s) => s.setCheckinAnswer)
  const setQuestionText = useStore((s) => s.setQuestionText)
  const addQuestion = useStore((s) => s.addQuestion)
  const removeQuestion = useStore((s) => s.removeQuestion)
  const insertBlocks = useStore((s) => s.insertBlocks)
  const notify = useStore((s) => s.notify)

  const questions = list.questions ?? []
  const checkins = list.checkins ?? []
  const current = checkins.find((c) => c.date === date)
  const answer = (id: string) => current?.answers[id] ?? ''
  const run = streak(checkins, today)
  const days = recentDays(checkins, today)
  const past = checkins.filter((c) => c.date !== date && hasAnswers(c))
  // Tomorrow's to-dos can only go on this week's board; earlier days have already gone by.
  const target = date === today ? tomorrowTarget(weekStart, date) : null

  const addToTomorrow = (lines: string[]) => {
    if (!target) return
    const mark = useStore.getState().historyLength()
    insertBlocks({ kind: 'day', day: target.day }, undefined, lines.map((t) => newBlock('todo', t)), undefined, false)
    setAdded(date)
    notify(`Added ${lines.length} ${lines.length === 1 ? 'to-do' : 'to-dos'} to ${target.label}`, {
      label: 'Undo',
      run: () => {
        const { undo, historyLength } = useStore.getState()
        while (historyLength() > mark && undo()) {
          /* back to before the add */
        }
        setAdded(null)
      },
    })
  }

  return (
    <div className="checkin">
      <details className="ci-why" open={whyOpen}>
        <summary>
          <span className="ci-why-lede">A few honest minutes at the end of the day turn what happened into what you learn.</span>
          <span className="ci-why-toggle">Why this works</span>
        </summary>
        <div className="ci-why-body">
          <ul>
            <li>
              <strong>It clears your head.</strong> Once the day is written down, you stop replaying it at night.
            </li>
            <li>
              <strong>Reflection is how experience becomes learning.</strong> Studies of end-of-day reflection find that people
              who write about their day improve faster than those who just keep going.
            </li>
            <li>
              <strong>Deciding tomorrow tonight helps you follow through.</strong> A plan made the evening before is far more
              likely to happen, and “Add to tomorrow” puts it straight on your week.
            </li>
          </ul>
          <p className="ci-why-head">Getting the most from it</p>
          <ul>
            <li>One line per question is enough. Aim for five minutes.</li>
            <li>Write facts, not verdicts: “skipped the gym after a late meeting”, not “I’m lazy”.</li>
            <li>Turn “could have done better” into a next step.</li>
            <li>Same time each evening. Missed a day? Just pick up again.</li>
          </ul>
        </div>
      </details>

      <div className="ci-top">
        <div className="ci-date">
          <button className="ci-step" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
            ‹
          </button>
          <h2 className="ci-day">{date === today ? 'Today' : longDate(date)}</h2>
          <button className="ci-step" aria-label="Next day" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}>
            ›
          </button>
          {date !== today && (
            <button className="ghost-btn subtle" onClick={() => setDate(today)}>
              Back to today
            </button>
          )}
        </div>
        <div className="ci-streak" aria-label={`${run}-day streak; check-ins over the last four weeks`}>
          <span className="ci-run">
            <strong>{run}</strong> day{run === 1 ? '' : 's'} in a row
          </span>
          <span className="ci-dots" aria-hidden="true">
            {days.map((d) => (
              <button
                key={d.date}
                tabIndex={-1}
                className={'ci-dot' + (d.done ? ' on' : '') + (d.date === date ? ' here' : '')}
                title={longDate(d.date)}
                onClick={() => setDate(d.date)}
              />
            ))}
          </span>
        </div>
      </div>

      <div className="ci-questions">
        {questions.map((q, i) => {
          const value = answer(q.id)
          const lines = q.tomorrow ? tomorrowLines(value) : []
          return (
            <section key={q.id} className="ci-card" style={hue(i)}>
              <div className="ci-q">
                <span className="ci-num">{i + 1}</span>
                {editing ? (
                  <input
                    className="ci-q-input"
                    value={q.text}
                    placeholder="Question"
                    aria-label={`Question ${i + 1}`}
                    onChange={(e) => setQuestionText(list.id, q.id, e.target.value)}
                  />
                ) : (
                  <label className="ci-q-text" htmlFor={`ci-${q.id}`}>
                    {q.text || 'Untitled question'}
                  </label>
                )}
                {editing && (
                  <button className="ci-remove" aria-label={`Remove question ${i + 1}`} onClick={() => removeQuestion(list.id, q.id)}>
                    ×
                  </button>
                )}
              </div>
              <textarea
                id={`ci-${q.id}`}
                className="ci-answer"
                rows={2}
                value={value}
                placeholder={q.hint ?? (q.tomorrow ? 'One thing per line' : 'Write freely…')}
                onChange={(e) => setAnswer(list.id, date, q.id, e.target.value)}
              />
              {q.tomorrow && target && lines.length > 0 && (
                <div className="ci-tomorrow">
                  {added === date ? (
                    <span className="ci-added">Added to {target.label} ✓</span>
                  ) : (
                    <button className="ghost-btn" onClick={() => addToTomorrow(lines)}>
                      Add {lines.length} to {target.label}
                    </button>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>

      <div className="ci-foot">
        <span className="ci-saved">Saves as you type</span>
        {editing && (
          <button className="ghost-btn subtle" onClick={() => addQuestion(list.id)}>
            + Add question
          </button>
        )}
        <button className="ghost-btn subtle" onClick={() => setEditing((e) => !e)}>
          {editing ? 'Done editing' : 'Edit questions'}
        </button>
      </div>

      {past.length > 0 && (
        <div className="ci-past">
          <h2 className="ci-past-title">Past check-ins</h2>
          {(showAll ? past : past.slice(0, PAST_SHOWN)).map((c) => (
            <article key={c.id} className="ci-entry">
              <button className="ci-entry-date" onClick={() => setDate(c.date)}>
                {longDate(c.date)}
              </button>
              {questions
                .filter((q) => c.answers[q.id]?.trim())
                .map((q) => (
                  <div key={q.id} className="ci-entry-row">
                    <div className="ci-entry-q">{q.text}</div>
                    <div className="ci-entry-a">{c.answers[q.id]}</div>
                  </div>
                ))}
            </article>
          ))}
          {!showAll && past.length > PAST_SHOWN && (
            <button className="ghost-btn subtle" onClick={() => setShowAll(true)}>
              Show all {past.length}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
