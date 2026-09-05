import { useState } from 'react'
import type { JournalEntry, List } from '../types'
import { useStore, type Loc } from '../store'
import { parseISODate } from '../week'
import { AddBlock, BlockItem } from './BlockItem'

function formatEntryDate(iso: string): { weekday: string; date: string } {
  const d = parseISODate(iso)
  return {
    weekday: d.toLocaleDateString(undefined, { weekday: 'long' }),
    date: d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' }),
  }
}

function EntryDate({ entry, listId }: { entry: JournalEntry; listId: string }) {
  const updateEntryDate = useStore((s) => s.updateEntryDate)
  const [editing, setEditing] = useState(false)
  const { weekday, date } = formatEntryDate(entry.date)

  if (editing) {
    return (
      <input
        type="date"
        className="entry-date-input"
        autoFocus
        defaultValue={entry.date}
        onBlur={() => setEditing(false)}
        onChange={(e) => {
          if (e.target.value) updateEntryDate(listId, entry.id, e.target.value)
        }}
      />
    )
  }
  return (
    <button className="entry-date" title="Change date" onClick={() => setEditing(true)}>
      <span className="entry-weekday">{weekday}</span>
      <span className="entry-day">{date}</span>
    </button>
  )
}

function EntryCard({ entry, listId }: { entry: JournalEntry; listId: string }) {
  const deleteEntry = useStore((s) => s.deleteEntry)
  const loc: Loc = { kind: 'entry', listId, entryId: entry.id }

  return (
    <article className="entry-card">
      <header className="entry-head">
        <EntryDate entry={entry} listId={listId} />
        <button
          className="remove entry-remove"
          aria-label="Delete entry"
          onClick={() => confirm('Delete this entry?') && deleteEntry(listId, entry.id)}
        >
          ×
        </button>
      </header>
      <ul className="todos">
        {entry.blocks.map((b) => (
          <BlockItem key={b.id} block={b} siblings={entry.blocks} loc={loc} />
        ))}
      </ul>
      <AddBlock loc={loc} />
    </article>
  )
}

/** Entries in a masonry grid, plus the editable template new entries start from. */
export function JournalBody({ list }: { list: List }) {
  const [showTemplate, setShowTemplate] = useState(false)
  const entries = list.entries ?? []
  const template = list.template ?? []
  const templateLoc: Loc = { kind: 'template', listId: list.id }

  return (
    <div className="journal">
      <div className="journal-bar">
        <button className="ghost-btn subtle" onClick={() => setShowTemplate((o) => !o)}>
          {showTemplate ? 'Hide entry template' : 'Edit entry template'}
        </button>
      </div>
      {showTemplate && (
        <article className="entry-card template">
          <header className="entry-head">
            <span className="entry-weekday">Entry template</span>
          </header>
          <p className="day-hint">Every new entry starts as a copy of these blocks.</p>
          <ul className="todos">
            {template.map((b) => (
              <BlockItem key={b.id} block={b} siblings={template} loc={templateLoc} />
            ))}
          </ul>
          <AddBlock loc={templateLoc} />
        </article>
      )}
      {entries.length === 0 && (
        <p className="journal-empty">No entries yet — hit “New entry” to write today’s.</p>
      )}
      <div className="masonry">
        {entries.map((e) => (
          <EntryCard key={e.id} entry={e} listId={list.id} />
        ))}
      </div>
    </div>
  )
}
