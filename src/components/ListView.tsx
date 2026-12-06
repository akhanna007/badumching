import { useStore } from '../store'
import type { List, PageKind } from '../types'
import { Cover } from './Cover'
import { TodoSection } from './TodoSection'
import { JournalBody } from './JournalView'
import { BoardBody } from './BoardView'
import { GanttBody, GanttNotes } from './GanttView'
import { SocialBody } from './SocialView'
import { CheckinBody } from './CheckinView'
import { DocToolbar } from './DocToolbar'
import { holdsGoal, isGoalsList, weekAlignment } from '../goals'
import { pageCounts } from '../social'
import { isEnter } from '../keys'

const KIND_LABEL: Record<PageKind, string> = {
  list: 'Page',
  doc: 'Page',
  journal: 'Journal',
  board: 'Board',
  gantt: 'Gantt',
  social: 'Social',
  checkin: 'Check-in',
}

/** "5 ideas · 3 drafts · 18 posts": ideas and drafts wherever they sit, posts meant to go out. */
function socialMeta(list: List): string {
  const { ideas, drafts, posts } = pageCounts(list)
  const n = (count: number, one: string) => `${count} ${count === 1 ? one : one + 's'}`
  return `${n(ideas, 'idea')} · ${n(drafts, 'draft')} · ${n(posts, 'post')}`
}

export function ListView({ listId }: { listId: string }) {
  const list = useStore((s) => s.data.lists.find((l) => l.id === listId))
  const renameList = useStore((s) => s.renameList)
  const deleteList = useStore((s) => s.deleteList)
  const setPageCover = useStore((s) => s.setPageCover)
  const setPageCoverPos = useStore((s) => s.setPageCoverPos)
  const setPageCoverHidden = useStore((s) => s.setPageCoverHidden)
  const addJournalEntry = useStore((s) => s.addJournalEntry)
  const usedForGoals = useStore((s) => isGoalsList(s.data, listId))
  const setGoalsPage = useStore((s) => s.setGoalsPage)
  const week = useStore((s) => s.data.week)
  if (!list) return null

  const kind: PageKind = list.kind ?? 'list'
  const isDoc = kind === 'list' || kind === 'doc'
  const isGoals = isDoc && usedForGoals
  // A page with Goal blocks on it is a goals page because of them; the toggle is for pages without any.
  const hasGoals = isDoc && holdsGoal(list.items)
  // A page's calendar holds dated items too; they count with the rest.
  const dated = Object.values(list.schedule ?? {}).flat()
  const open = [...list.items, ...dated].filter((b) => b.type === 'todo' && !b.done).length
  const aligned = isGoals ? weekAlignment(week) : null

  return (
    <div
      className={'view list-view kind-' + kind}
      onClick={(e) => {
        if (kind !== 'list' && kind !== 'doc') return
        // Click anywhere empty on the page → start adding an item. A drag that selected text is not
        // that click, and neither is one that started on one line and ended on another.
        const target = e.target as HTMLElement
        if (target.closest('.block, .todos, button, input, [contenteditable="true"]')) return
        if (!window.getSelection()?.isCollapsed) return
        e.currentTarget.querySelector<HTMLElement>('.add-input, .add-line')?.focus()
      }}
    >
      {!list.coverHidden && (
        <Cover
          cover={list.cover}
          pos={list.coverPos ?? 50}
          credit={list.coverCredit}
          searchHint={list.name}
          onCover={(c, credit) => setPageCover(list.id, c, credit)}
          onPos={(p) => setPageCoverPos(list.id, p)}
          onHide={() => setPageCoverHidden(list.id, true)}
        />
      )}
      <header className="view-head">
        <div className="view-heading">
          <span className="eyebrow">{isGoals ? 'Goals' : KIND_LABEL[kind]}</span>
          <input
            className="view-title title-input"
            value={list.name}
            aria-label="Page name"
            onChange={(e) => renameList(list.id, e.target.value)}
            onKeyDown={(e) => isEnter(e) && e.currentTarget.blur()}
          />
        </div>
        <div className="view-tools">
          {aligned && aligned.total > 0 ? (
            <span className="view-meta" title="To-dos on the week with a goal, over all of them">
              This week · {aligned.linked} of {aligned.total} items on a goal
            </span>
          ) : kind === 'social' ? (
            <span className="view-meta">{socialMeta(list)}</span>
          ) : (
            kind !== 'journal' && kind !== 'gantt' && open > 0 && <span className="view-meta">{open} open</span>
          )}
          {isDoc && !hasGoals && (
            <button
              className="ghost-btn subtle"
              title={isGoals ? 'Items elsewhere link to the Goal blocks on this page' : 'Let items link to the Goal blocks on this page, alongside any other goals page'}
              onClick={() => setGoalsPage(list.id, !isGoals)}
            >
              {isGoals ? 'Stop using for goals' : 'Use for goals'}
            </button>
          )}
          {list.coverHidden && (
            <button className="ghost-btn subtle" onClick={() => setPageCoverHidden(list.id, false)}>
              Add cover
            </button>
          )}
          {kind === 'journal' && (
            <button className="primary-btn small" onClick={() => addJournalEntry(list.id)}>
              New entry
            </button>
          )}
          <button
            className="ghost-btn subtle"
            onClick={() => {
              const [count, what] =
                kind === 'journal'
                  ? [(list.entries ?? []).length, 'entries']
                  : kind === 'board'
                    ? [(list.columns ?? []).reduce((n, c) => n + c.blocks.length, 0), 'cards']
                    : kind === 'gantt'
                      ? [(list.tasks ?? []).length, 'tasks']
                      : kind === 'social'
                        ? [Object.values(list.schedule ?? {}).reduce((n, b) => n + b.length, 0), 'posts']
                        : kind === 'checkin'
                          ? [(list.checkins ?? []).length, 'check-ins']
                        : [list.items.length + dated.length, 'items']
              if (confirm(`Delete “${list.name}” and its ${count} ${what}?`)) {
                deleteList(list.id)
              }
            }}
          >
            Delete page
          </button>
        </div>
      </header>

      {kind === 'journal' ? (
        <JournalBody list={list} />
      ) : kind === 'board' ? (
        <BoardBody list={list} />
      ) : kind === 'gantt' ? (
        <>
          <GanttBody list={list} />
          <GanttNotes list={list} />
        </>
      ) : kind === 'social' ? (
        <SocialBody list={list} />
      ) : kind === 'checkin' ? (
        <CheckinBody list={list} />
      ) : (
        <>
          <DocToolbar list={list} />
          <TodoSection className="doc-body" blocks={list.items} loc={{ kind: 'list', listId: list.id }} doc />
        </>
      )}
    </div>
  )
}
