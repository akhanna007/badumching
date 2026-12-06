import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Folder, List, Look, PageKind, Theme } from '../types'
import { GOAL_MARKERS, goalMarkerOf } from '../types'
import { sidebarOrder, useStore, type Loc, type View } from '../store'
import { formatWeekShort } from '../week'
import { useTodoDrop } from './TodoSection'
import { CalendarSettings } from './CalendarSettings'
import { AccountSettings, SignInForm, buildLabel } from './AccountSettings'
import { AssistantSettings } from './AssistantSettings'
import { useSync, type SyncStatus } from '../sync'
import { applyDefaultPageCover } from '../unsplash'
import { DEFAULT_DAY_HOURS } from '../capacity'
import { isEnter } from '../keys'
import { useAgentSettings } from '../ai/settings'
import { providerName } from '../ai/chooseConfig'

export const ACCENTS = [
  { id: 'iris', color: '#5b5bd6' },
  { id: 'teal', color: '#12a594' },
  { id: 'green', color: '#30a46c' },
  { id: 'amber', color: '#d97706' },
  { id: 'rose', color: '#e93d82' },
  { id: 'graphite', color: '#5c5c66' },
]

/** True for a custom accent stored as #rrggbb (what the color input produces). */
export const isHexColor = (v: string): boolean => /^#[0-9a-f]{6}$/i.test(v)

const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'system', label: 'Auto' },
  { id: 'dark', label: 'Dark' },
]

const LOOKS: { id: Look; label: string }[] = [
  { id: 'clean', label: 'Clean' },
  { id: 'modern', label: 'Modern' },
]

/** The dot beside "Logged in": green while the account syncs, red when the last sync failed. */
const SYNC_DOT: Record<SyncStatus, string> = {
  unconfigured: '',
  'signed-out': '',
  syncing: '',
  synced: ' on',
  error: ' err',
}

/** Pages dragged between sidebar folders. */
const PAGE_DRAG = 'application/x-badumching-page'
const FOLDER_DRAG = 'application/x-badumching-folder'

/** Where a dragged page or folder would land among a list of sidebar rows, and the line to draw. */
interface RowSlot {
  index: number
  top: number
}

/**
 * The slot under the pointer among a container's rows: how many rows have their middle above it.
 * A folder counts by its header line, so its open contents don't stretch it.
 */
function rowSlot(container: HTMLElement, rows: HTMLElement[], y: number): RowSlot | undefined {
  if (!rows.length) return undefined
  const line = (row: HTMLElement) => (row.querySelector<HTMLElement>(':scope > .folder-row') ?? row).getBoundingClientRect()
  let index = 0
  while (index < rows.length && y > line(rows[index]).top + line(rows[index]).height / 2) index++
  const edge = index < rows.length ? line(rows[index]).top : rows[rows.length - 1].getBoundingClientRect().bottom
  return { index, top: edge - container.getBoundingClientRect().top - container.clientTop }
}

/** Drop handling for a list of sidebar rows: pages (and, at the top level, folders) land at the slot. */
function useRowDrop(folderId: string | undefined, rowSelector: string) {
  const moveSidebarItem = useStore((s) => s.moveSidebarItem)
  const [slot, setSlot] = useState<RowSlot | undefined>(undefined)
  const accepts = (types: readonly string[]) => types.includes(PAGE_DRAG) || (!folderId && types.includes(FOLDER_DRAG))
  const dropProps = {
    onDragOver: (e: DragEvent) => {
      if (!accepts(e.dataTransfer.types)) return
      // Rows nested in a folder have a drop zone of their own.
      const target = e.target as HTMLElement
      const zone = target.closest<HTMLElement>('.row-drop')
      if (zone !== e.currentTarget) {
        setSlot(undefined)
        return
      }
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'move'
      const el = e.currentTarget as HTMLElement
      const next = rowSlot(el, [...el.querySelectorAll<HTMLElement>(rowSelector)], e.clientY)
      setSlot((prev) => (prev?.index === next?.index && prev?.top === next?.top ? prev : next))
    },
    onDragLeave: (e: DragEvent) => {
      if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
      setSlot(undefined)
    },
    onDrop: (e: DragEvent) => {
      const id = e.dataTransfer.getData(PAGE_DRAG) || (!folderId ? e.dataTransfer.getData(FOLDER_DRAG) : '')
      setSlot(undefined)
      if (!id) return
      e.preventDefault()
      e.stopPropagation()
      const el = e.currentTarget as HTMLElement
      const at = rowSlot(el, [...el.querySelectorAll<HTMLElement>(rowSelector)], e.clientY)
      moveSidebarItem(id, folderId, at?.index ?? Number.MAX_SAFE_INTEGER)
    },
  }
  return { slot, dropProps }
}

const STAR = 'M36.5 6.3Q37.74 11.26 42.7 12.5Q37.74 13.74 36.5 18.7Q35.26 13.74 30.3 12.5Q35.26 11.26 36.5 6.3Z'

function Diamond({ cx, cy, s }: { cx: number; cy: number; s: number }) {
  return (
    <rect
      x={cx - s / 2}
      y={cy - s / 2}
      width={s}
      height={s}
      rx={s * 0.12}
      transform={`rotate(45 ${cx} ${cy})`}
    />
  )
}

/**
 * The rimshot as a mark: a beat, a bigger beat, and the crash, three diamonds
 * rising on a shallow diagonal. The crash has a four-point burst cut out of it.
 */
function BrandMark({ height = 40 }: { height?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const id = (name: string) => `${name}-${uid}`
  const diamonds = (
    <>
      <Diamond cx={5} cy={22} s={6} />
      <Diamond cx={17} cy={18.5} s={9} />
      <Diamond cx={36.5} cy={12.5} s={17} />
    </>
  )
  return (
    <svg
      className="brand-mark"
      viewBox="0 0 50 27"
      width={Math.round((height * 50) / 27)}
      height={height}
      role="img"
      aria-label="WeekPilot"
    >
      <defs>
        {/*
          One soft wash, the way the today card is lit: darkest at the left where the first
          beat sits, easing to the plain accent by the crash and a touch lighter at its far tip.
        */}
        <radialGradient id={id('wash')} cx="0" cy="27" r="54" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--accent) 76%, #000)' }} />
          <stop offset="0.7" style={{ stopColor: 'var(--accent)' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--accent) 92%, #fff)' }} />
        </radialGradient>
        {/* The three diamonds, with the burst cut from the crash, clip the wash. */}
        <mask id={id('mark')}>
          <g fill="#fff">{diamonds}</g>
          <path d={STAR} fill="#000" />
        </mask>
      </defs>
      <rect width="50" height="27" fill={`url(#${id('wash')})`} mask={`url(#${id('mark')})`} />
    </svg>
  )
}

type IconName =
  | 'week'
  | 'list'
  | 'doc'
  | 'journal'
  | 'board'
  | 'gantt'
  | 'social'
  | 'folder'
  | 'plus'
  | 'archive'
  | 'sync'
  | 'cloud'
  | 'gear'
  | 'search'
  | 'chevron'
  | 'book'
  | 'sparkles'

/** 16px stroke icons for the nav; all share one line weight so they read as a set. */
function Icon({ name, className = 'nav-icon' }: { name: IconName; className?: string }) {
  const shared = {
    className,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }
  switch (name) {
    case 'sparkles':
      return (
        <svg {...shared}>
          <path d="M8 1.5a.5.5 0 0 1 .5.5c0 3 2.5 5.5 5.5 5.5a.5.5 0 0 1 0 1c-3 0-5.5 2.5-5.5 5.5a.5.5 0 0 1-1 0c0-3-2.5-5.5-5.5-5.5a.5.5 0 0 1 0-1c3 0 5.5-2.5 5.5-5.5a.5.5 0 0 1 .5-.5z" fill="currentColor" stroke="none" />
          <path d="M12 2.5a.3.3 0 0 1 .3.3c0 1 .8 1.8 1.8 1.8a.3.3 0 0 1 0 .6c-1 0-1.8.8-1.8 1.8a.3.3 0 0 1-.6 0c0-1-.8-1.8-1.8-1.8a.3.3 0 0 1 0-.6c1 0 1.8-.8 1.8-1.8a.3.3 0 0 1 .3-.3z" fill="currentColor" stroke="none" opacity=".8" />
        </svg>
      )
    case 'week':
      return (
        <svg {...shared}>
          <rect x="2" y="3" width="12" height="11" rx="2" />
          <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
        </svg>
      )
    case 'list':
      return (
        <svg {...shared}>
          <path d="M5.5 4h8.5M5.5 8h8.5M5.5 12h8.5" />
          <circle cx="2.5" cy="4" r=".9" fill="currentColor" stroke="none" />
          <circle cx="2.5" cy="8" r=".9" fill="currentColor" stroke="none" />
          <circle cx="2.5" cy="12" r=".9" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'doc':
      return (
        <svg {...shared}>
          <path d="M4 1.5h5.5L13 5v9.5H4z" />
          <path d="M9.5 1.5V5H13M6.5 8.5h3M6.5 11h3" />
        </svg>
      )
    case 'journal':
      return (
        <svg {...shared}>
          <path d="M3 2.5h8a2 2 0 0 1 2 2v9h-8a2 2 0 0 1-2-2z" />
          <path d="M5.5 2.5v11M8.5 6.2c.5-1 2-1 2.3.1.2.9-1.2 2-2.3 2.6-1.1-.6-2.5-1.7-2.3-2.6.3-1.1 1.8-1.1 2.3-.1z" fill="currentColor" stroke="none" opacity=".7" />
        </svg>
      )
    case 'board':
      return (
        <svg {...shared}>
          <rect x="1.5" y="2.5" width="3.6" height="11" rx="1" />
          <rect x="6.2" y="2.5" width="3.6" height="7.5" rx="1" />
          <rect x="10.9" y="2.5" width="3.6" height="9.5" rx="1" />
        </svg>
      )
    case 'gantt':
      return (
        <svg {...shared} strokeWidth={2.2}>
          <path d="M2 4h6.5M5.5 8h8M2.5 12h5" />
        </svg>
      )
    case 'social':
      return (
        <svg {...shared}>
          <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
          <path d="M5.3 10.7a3.8 3.8 0 0 1 0-5.4M10.7 5.3a3.8 3.8 0 0 1 0 5.4M3.2 12.8a6.8 6.8 0 0 1 0-9.6M12.8 3.2a6.8 6.8 0 0 1 0 9.6" />
        </svg>
      )
    case 'folder':
      return (
        <svg {...shared}>
          <path d="M1.5 4A1.5 1.5 0 0 1 3 2.5h3l2 2h5A1.5 1.5 0 0 1 14.5 6v6a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12z" />
        </svg>
      )
    case 'plus':
      return (
        <svg {...shared}>
          <path d="M8 3v10M3 8h10" />
        </svg>
      )
    case 'archive':
      return (
        <svg {...shared}>
          <rect x="1.5" y="2.5" width="13" height="3.5" rx="1" />
          <path d="M3 6v6.5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6M6.5 9h3" />
        </svg>
      )
    case 'sync':
      return (
        <svg {...shared}>
          <path d="M13 8a5 5 0 0 1-8.6 3.5M3 8a5 5 0 0 1 8.6-3.5" />
          <path d="M11.5 1.8v2.9h-2.9M4.5 14.2v-2.9h2.9" />
        </svg>
      )
    case 'cloud':
      return (
        <svg {...shared}>
          <path d="M5 13h6.5a3 3 0 0 0 .3-6A4.3 4.3 0 0 0 3.6 8.6 2.3 2.3 0 0 0 5 13z" />
        </svg>
      )
    case 'gear':
      return (
        <svg {...shared}>
          <circle cx="8" cy="8" r="2.2" />
          <path d="M8 1.6v2.1M8 12.3v2.1M1.6 8h2.1M12.3 8h2.1M3.5 3.5l1.5 1.5M11 11l1.5 1.5M12.5 3.5 11 5M5 11l-1.5 1.5" />
          <circle cx="8" cy="8" r="4.6" />
        </svg>
      )
    case 'search':
      return (
        <svg {...shared}>
          <circle cx="7" cy="7" r="4.3" />
          <path d="M10.3 10.3 13.5 13.5" />
        </svg>
      )
    case 'chevron':
      return (
        <svg {...shared} width="12" height="12">
          <path d="M6 3.5 10.5 8 6 12.5" />
        </svg>
      )
    case 'book':
      return (
        <svg {...shared}>
          <path d="M2.5 3.2A1.2 1.2 0 0 1 3.7 2H8v11.5H3.7a1.2 1.2 0 0 1-1.2-1.2z" />
          <path d="M13.5 3.2A1.2 1.2 0 0 0 12.3 2H8v11.5h4.3a1.2 1.2 0 0 0 1.2-1.2z" />
        </svg>
      )
  }
}

const sameView = (a: View, b: View) =>
  a.name === b.name &&
  (a.name !== 'list' || a.listId === (b as { listId: string }).listId) &&
  (a.name !== 'archive' || a.weekId === (b as { weekId: string }).weekId)

/** A nav row; `dropLoc` accepts todo drops, `pageId` makes the row draggable into folders. */
function NavItem({
  view,
  dropLoc,
  pageId,
  children,
}: {
  view: View
  dropLoc?: Loc
  pageId?: string
  children: ReactNode
}) {
  const current = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const { over, dropProps } = useTodoDrop(dropLoc)

  return (
    <button
      className={'nav-item' + (sameView(current, view) ? ' active' : '') + (over ? ' drag-over' : '')}
      onClick={() => setView(view)}
      draggable={!!pageId}
      onDragStart={
        pageId
          ? (e) => {
              e.dataTransfer.setData(PAGE_DRAG, pageId)
              e.dataTransfer.effectAllowed = 'move'
            }
          : undefined
      }
      {...dropProps}
    >
      {children}
    </button>
  )
}

const pageIcon = (kind: PageKind | undefined): IconName =>
  kind === 'journal' || kind === 'checkin' ? 'journal' : kind === 'board' ? 'board' : kind === 'gantt' ? 'gantt' : kind === 'social' ? 'social' : 'doc'

function PageRow({ page }: { page: List }) {
  const kind = page.kind ?? 'doc'
  const dropLoc: Loc | undefined =
    kind === 'journal' || kind === 'gantt' || kind === 'checkin'
      ? undefined
      : kind === 'board'
        ? page.columns?.length
          ? { kind: 'column', listId: page.id, columnId: page.columns[0].id }
          : undefined
        : { kind: 'list', listId: page.id }
  return (
    <NavItem view={{ name: 'list', listId: page.id }} dropLoc={dropLoc} pageId={page.id}>
      <Icon name={pageIcon(kind)} />
      <span className="nav-text">{page.name}</span>
    </NavItem>
  )
}

function FolderRow({ folder, pages }: { folder: Folder; pages: List[] }) {
  const renameFolder = useStore((s) => s.renameFolder)
  const deleteFolder = useStore((s) => s.deleteFolder)
  const movePageToFolder = useStore((s) => s.movePageToFolder)
  const [open, setOpen] = useState(true)
  const [renaming, setRenaming] = useState(false)
  const [over, setOver] = useState(false)
  const { slot, dropProps } = useRowDrop(folder.id, ':scope > .nav-item')

  return (
    <div className="side-folder">
      <div
        className={'nav-item folder-row' + (over ? ' drag-over' : '')}
        role="button"
        draggable={!renaming}
        onDragStart={(e: DragEvent) => {
          e.dataTransfer.setData(FOLDER_DRAG, folder.id)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onClick={() => !renaming && setOpen((o) => !o)}
        onDoubleClick={() => setRenaming(true)}
        onDragOver={(e: DragEvent) => {
          if (!e.dataTransfer.types.includes(PAGE_DRAG)) return
          e.preventDefault()
          e.stopPropagation()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e: DragEvent) => {
          setOver(false)
          const id = e.dataTransfer.getData(PAGE_DRAG)
          if (!id) return
          e.preventDefault()
          e.stopPropagation()
          movePageToFolder(id, folder.id)
          setOpen(true)
        }}
      >
        <span className={'caret' + (open ? ' open' : '')}>
          <Icon name="chevron" className="" />
        </span>
        <Icon name="folder" />
        {renaming ? (
          <input
            className="nav-input inline"
            autoFocus
            value={folder.name}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => renameFolder(folder.id, e.target.value)}
            onBlur={() => setRenaming(false)}
            onKeyDown={(e) => (isEnter(e) || e.key === 'Escape') && setRenaming(false)}
          />
        ) : (
          <span className="nav-text" title="Double-click to rename">
            {folder.name}
          </span>
        )}
        <button
          className="remove folder-remove"
          aria-label="Delete folder"
          onClick={(e) => {
            e.stopPropagation()
            if (
              pages.length === 0 ||
              confirm(`Delete folder “${folder.name}”? Its ${pages.length} pages move back out.`)
            ) {
              deleteFolder(folder.id)
            }
          }}
        >
          ×
        </button>
      </div>
      {open && (
        <div className="folder-items row-drop" {...dropProps}>
          {pages.length === 0 && <div className="folder-empty">Drag pages here</div>}
          {pages.map((l) => (
            <PageRow key={l.id} page={l} />
          ))}
          {slot && <span className="drop-line" style={{ top: slot.top, left: 6, right: 0 }} aria-hidden="true" />}
        </div>
      )}
    </div>
  )
}

type PanelKind = PageKind | 'folder'

const PANEL_KINDS: { id: PanelKind; icon: IconName; label: string; desc: string }[] = [
  { id: 'doc', icon: 'doc', label: 'Page', desc: 'Write freely: text, lists & to-dos' },
  { id: 'journal', icon: 'journal', label: 'Journal', desc: 'Dated entries from a template' },
  { id: 'checkin', icon: 'journal', label: 'Daily check-in', desc: 'The same questions, answered each evening' },
  { id: 'board', icon: 'board', label: 'Board', desc: 'Kanban columns & cards' },
  { id: 'gantt', icon: 'gantt', label: 'Gantt', desc: 'Tasks on a timeline' },
  { id: 'social', icon: 'social', label: 'Social', desc: 'Ideas and drafts over the month ahead' },
  { id: 'folder', icon: 'folder', label: 'Folder', desc: 'Group pages in the sidebar' },
]

function NewPage() {
  const addList = useStore((s) => s.addList)
  const addFolder = useStore((s) => s.addFolder)
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [kind, setKind] = useState<PanelKind>('doc')
  const [name, setName] = useState('')
  const [top, setTop] = useState(200)
  const btnRef = useRef<HTMLButtonElement>(null)

  const openPanel = () => {
    const r = btnRef.current!.getBoundingClientRect()
    // Keeps the whole panel on screen; it is about 462px tall with the name field at the bottom.
    setTop(Math.max(12, Math.min(r.top - 8, window.innerHeight - 480)))
    setKind('doc')
    setName('')
    setClosing(false)
    setOpen(true)
  }

  // Fold away, then unmount once the exit animation has played.
  const close = () => {
    setClosing(true)
    setTimeout(() => {
      setOpen(false)
      setClosing(false)
    }, 140)
  }

  const create = () => {
    if (!name.trim()) return
    if (kind === 'folder') {
      addFolder(name.trim())
    } else {
      const id = addList(name.trim(), kind)
      // Fire-and-forget: new pages get a themed Unsplash cover when a key is set.
      void applyDefaultPageCover(id, name.trim())
    }
    close()
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.new-page-panel, .new-page-btn')) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <>
      <button
        ref={btnRef}
        className="nav-item quiet new-page-btn"
        onClick={() => (open ? close() : openPanel())}
      >
        <Icon name="plus" />
        New page
      </button>
      {open &&
        createPortal(
          <div className={'new-page-panel' + (closing ? ' closing' : '')} style={{ top }}>
            <div className="panel-title">New page</div>
            <div className="panel-kinds">
              {PANEL_KINDS.map((k) => (
                <button
                  key={k.id}
                  className={'panel-kind' + (kind === k.id ? ' sel' : '')}
                  onClick={() => setKind(k.id)}
                >
                  <Icon name={k.icon} />
                  <span className="pk-label">{k.label}</span>
                  <span className="pk-desc">{k.desc}</span>
                </button>
              ))}
            </div>
            {/* The template is picked first; the name closes it out, and typing works straight away. */}
            <label className="panel-name">
              <span className="panel-name-hint">…let's give it a name</span>
              <input
                className="text-field panel-name-input"
                autoFocus
                placeholder={kind === 'folder' ? 'Folder name' : 'Page name'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => isEnter(e) && create()}
              />
            </label>
            <div className="panel-foot">
              <button className="ghost-btn" onClick={close}>
                Cancel
              </button>
              <button className="primary-btn small" disabled={!name.trim()} onClick={create}>
                Create
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

export function Sidebar() {
  const lists = useStore((s) => s.data.lists)
  const folders = useStore((s) => s.data.folders)
  const order = useStore((s) => s.data.order)
  const moveSidebarItem = useStore((s) => s.moveSidebarItem)
  const { slot: treeSlot, dropProps: treeDrop } = useRowDrop(undefined, ':scope > .nav-item, :scope > .side-folder')
  const archive = useStore((s) => s.data.archive)
  const settings = useStore((s) => s.data.settings)
  const agentEngine = useAgentSettings((s) => s.engine)
  const chatProvider = useAgentSettings((s) => providerName(s.custom.baseUrl))
  const setAccent = useStore((s) => s.setAccent)
  const setTheme = useStore((s) => s.setTheme)
  const setLook = useStore((s) => s.setLook)
  const setGoalMarker = useStore((s) => s.setGoalMarker)
  const openView = useStore((s) => s.setView)
  const currentView = useStore((s) => s.view)
  const setDayHours = useStore((s) => s.setDayHours)
  const setName = useStore((s) => s.setName)
  const setDoneToTop = useStore((s) => s.setDoneToTop)
  const setHideMeetingTimes = useStore((s) => s.setHideMeetingTimes)
  const panelRequest = useStore((s) => s.panelRequest)
  const requestPanel = useStore((s) => s.requestPanel)
  const setPalette = useStore((s) => s.setPalette)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [calOpen, setCalOpen] = useState(false)
  const [geminiOpen, setGeminiOpen] = useState(false)
  // Small viewports collapse everything but the logo behind this toggle.
  const [menuOpen, setMenuOpen] = useState(false)
  const calendar = useStore((s) => s.data.settings.calendar)
  const customAccent = isHexColor(settings.accent)
  const sync = useSync()
  const [syncOpen, setSyncOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsClosing, setSettingsClosing] = useState(false)
  // Signing in happens right here in the drawer: the form unfolds under the Sign in button.
  const [signInOpen, setSignInOpen] = useState(false)

  // The drawer rises from the gear; closing plays the exit animation, then unmounts.
  const closeSettings = () => {
    if (!settingsOpen || settingsClosing) return
    setSettingsClosing(true)
    setTimeout(() => {
      setSettingsOpen(false)
      setSettingsClosing(false)
      setSignInOpen(false)
    }, 240)
  }
  const toggleSettings = () => {
    if (settingsOpen) closeSettings()
    else {
      setSettingsClosing(false)
      setSettingsOpen(true)
    }
  }

  // A tool asked for Settings or one of its panels: open it the way the gear would, then clear the request.
  useEffect(() => {
    if (!panelRequest) return
    // The request is a one-off command from outside React, answered and then cleared: an effect is the place for it.
    // oxlint-disable-next-line react/set-state-in-effect
    setMenuOpen(true)
    setSettingsClosing(false)
    setSettingsOpen(true)
    if (panelRequest === 'calendar') setCalOpen(true)
    // Signed out, "sync" means signing in, which the drawer does itself; signed in, it is the account panel.
    if (panelRequest === 'sync') {
      if (useSync.getState().status === 'signed-out') setSignInOpen(true)
      else setSyncOpen(true)
    }
    if (panelRequest === 'voice') setGeminiOpen(true)
    requestPanel(undefined)
  }, [panelRequest, requestPanel])

  useEffect(() => {
    if (!settingsOpen) return
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.settings-drawer, .settings-btn, .modal-overlay')) closeSettings()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSettings()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  })

  return (
    <aside className={'sidebar' + (menuOpen ? ' open' : '')}>
      <div className="brand">
        <BrandMark />
        <button
          className="menu-toggle"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path className="bar-1" d="M3 6h14" />
            <path className="bar-2" d="M3 10h14" />
            <path className="bar-3" d="M3 14h14" />
          </svg>
        </button>
      </div>
      <div
        className="sidebar-menu"
        onClick={(e) => {
          // Choosing a page closes the menu; folders, "New page" and settings keep it open.
          const item = (e.target as HTMLElement).closest('.nav-item')
          if (item && !item.classList.contains('folder') && !item.classList.contains('quiet')) setMenuOpen(false)
        }}
      >
      <div className="sidebar-menu-inner">
      <nav className="nav">
        <NavItem view={{ name: 'week' }} dropLoc={{ kind: 'day', day: 'notes' }}>
          <Icon name="week" />
          <span className="nav-text">This Week</span>
        </NavItem>
        <button
          className="nav-item quiet search-btn"
          onClick={() => {
            // On a phone the menu would otherwise stay open behind the palette and over the result.
            setMenuOpen(false)
            setPalette(true)
          }}
        >
          <Icon name="search" />
          <span className="nav-text">Search</span>
          <kbd className="nav-kbd" aria-hidden="true">⌘K</kbd>
        </button>

        <div
          className="nav-label"
          onDragOver={(e: DragEvent) => {
            if (e.dataTransfer.types.includes(PAGE_DRAG)) e.preventDefault()
          }}
          onDrop={(e: DragEvent) => {
            // Dropped on the heading: a page goes to the top of the list, out of any folder.
            const id = e.dataTransfer.getData(PAGE_DRAG)
            if (id) moveSidebarItem(id, undefined, 0)
          }}
        >
          Pages
        </div>
        <div className="page-tree row-drop" {...treeDrop}>
          {sidebarOrder({ lists, folders, order }).map((id) => {
            const folder = folders.find((f) => f.id === id)
            if (folder) return <FolderRow key={id} folder={folder} pages={lists.filter((l) => l.folderId === id)} />
            const page = lists.find((l) => l.id === id)
            return page ? <PageRow key={id} page={page} /> : null
          })}
          {treeSlot && <span className="drop-line" style={{ top: treeSlot.top, left: 0, right: 0 }} aria-hidden="true" />}
        </div>
        <NewPage />

        <button
          className="nav-item folder"
          aria-expanded={archiveOpen}
          onClick={() => setArchiveOpen((o) => !o)}
        >
          <span className={'caret' + (archiveOpen ? ' open' : '')}>
            <Icon name="chevron" className="" />
          </span>
          <span className="nav-text">Weekly Archive</span>
          {archive.length > 0 && <span className="nav-count">{archive.length}</span>}
        </button>
        {archiveOpen && (
          <div className="folder-items">
            {archive.length === 0 && <div className="folder-empty">Nothing archived yet</div>}
            {archive.map((w) => (
              <NavItem key={w.id} view={{ name: 'archive', weekId: w.id }}>
                <span className="nav-text">Week of {formatWeekShort(w.start)}</span>
              </NavItem>
            ))}
          </div>
        )}
      </nav>

      <footer className="sidebar-foot">
        <button
          className={'nav-item quiet settings-btn' + (settingsOpen && !settingsClosing ? ' open' : '')}
          aria-expanded={settingsOpen}
          onClick={toggleSettings}
        >
          <Icon name="gear" />
          <span className="nav-text">Settings</span>
        </button>
      </footer>
      {settingsOpen && (
        <div className={'settings-drawer' + (settingsClosing ? ' closing' : '')} role="dialog" aria-label="Settings">
          {/* The account comes first: one big sign-in, or a quiet "logged in" that opens the account panel. */}
          {sync.status !== 'unconfigured' && (
            <div className="settings-group">
              {sync.status === 'signed-out' ? (
                signInOpen ? (
                  <div className="settings-signin">
                    <div className="panel-title">Sign in</div>
                    <SignInForm compact onDone={() => setSignInOpen(false)} onCancel={() => setSignInOpen(false)} />
                  </div>
                ) : (
                  <>
                    <button className="primary-btn sign-in-btn" onClick={() => setSignInOpen(true)}>
                      Sign in
                    </button>
                    <span className="account-note">Sync across your devices</span>
                  </>
                )
              ) : (
                <button
                  className="ghost-btn account-btn"
                  title={sync.email ? `Signed in as ${sync.email}` : 'Signed in'}
                  onClick={() => setSyncOpen(true)}
                >
                  <span className={'cal-dot' + SYNC_DOT[sync.status]} />
                  Logged in
                </button>
              )}
            </div>
          )}
          <div className="settings-group">
            <label className="panel-title" htmlFor="settings-name">
              Your name
            </label>
            <input
              id="settings-name"
              className="name-input"
              type="text"
              autoComplete="given-name"
              maxLength={40}
              placeholder="For the greeting and the assistant"
              defaultValue={settings.name ?? ''}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="settings-group">
            <div className="panel-title">Help</div>
            <button
              className="nav-item quiet cal-link"
              onClick={() => {
                // Closing the guide goes back to whatever was open; a guide opened from the guide keeps the first origin.
                openView({ name: 'guide', from: currentView.name === 'guide' ? currentView.from : currentView })
                closeSettings()
              }}
            >
              <Icon name="book" />
              <span className="nav-text">How this works</span>
            </button>
          </div>
          <div className="settings-group">
            <div className="panel-title">Appearance</div>
        <div className="swatches" role="group" aria-label="Accent color">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              className={'swatch' + (settings.accent === a.id ? ' active' : '')}
              style={{ background: a.color }}
              aria-label={a.id}
              onClick={() => setAccent(a.id)}
            />
          ))}
          {/* Any color: the native picker sits invisibly over a rainbow swatch, which takes the chosen color once set. */}
          <span
            className={'swatch custom' + (customAccent ? ' active' : '')}
            style={customAccent ? { background: settings.accent } : undefined}
            title="Custom color"
          >
            <input
              type="color"
              aria-label="Custom accent color"
              value={customAccent ? settings.accent : (ACCENTS.find((a) => a.id === settings.accent)?.color ?? '#5b5bd6')}
              onInput={(e) => setAccent(e.currentTarget.value)}
            />
          </span>
        </div>
        <div className="theme-seg" role="group" aria-label="Look">
          {LOOKS.map((l) => (
            <button
              key={l.id}
              className={'look-' + l.id + ((settings.look ?? 'clean') === l.id ? ' active' : '')}
              onClick={() => setLook(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="theme-seg" role="group" aria-label="Theme">
          {THEMES.map((t) => (
            <button
              key={t.id}
              className={settings.theme === t.id ? 'active' : ''}
              onClick={() => setTheme(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
          </div>
          <div className="settings-group">
            <div className="panel-title">Goal labels</div>
            <div className="theme-seg" role="group" aria-label="How items show their goal">
              {GOAL_MARKERS.map((m) => (
                <button
                  key={m.id}
                  className={goalMarkerOf(settings.goalMarker) === m.id ? 'active' : ''}
                  onClick={() => setGoalMarker(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <div className="settings-group">
            <div className="panel-title">Capacity</div>
            <label className="cap-row">
              <span>Hours of work in a weekday</span>
              <input
                className="cap-input"
                type="number"
                min={1}
                max={16}
                step={0.5}
                value={settings.dayHours ?? DEFAULT_DAY_HOURS}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  if (n >= 1 && n <= 16) setDayHours(n === DEFAULT_DAY_HOURS ? undefined : n)
                }}
              />
            </label>
          </div>
          <div className="settings-group">
            <div className="panel-title">Checked off</div>
            <div className="theme-seg" role="group" aria-label="Where a to-do goes when it is checked off">
              <button className={settings.doneToTop ? '' : 'active'} onClick={() => setDoneToTop(false)}>
                Stays put
              </button>
              <button className={settings.doneToTop ? 'active' : ''} onClick={() => setDoneToTop(true)}>
                Rises to the top
              </button>
            </div>
          </div>
          <div className="settings-group">
            <div className="panel-title">Meeting times</div>
            <div className="theme-seg" role="group" aria-label="Whether imported meetings show their time">
              <button className={settings.hideMeetingTimes ? '' : 'active'} onClick={() => setHideMeetingTimes(false)}>
                Shown
              </button>
              <button className={settings.hideMeetingTimes ? 'active' : ''} onClick={() => setHideMeetingTimes(true)}>
                Hidden
              </button>
            </div>
          </div>
          <div className="settings-group">
            <div className="panel-title">Connections</div>
        <button className="nav-item quiet cal-link" onClick={() => setCalOpen(true)}>
          <Icon name="sync" />
          <span className="nav-text">Calendar sync</span>
          <span className="cal-provider">
            <span className={'cal-dot' + (calendar ? ' on' : '')} />
            {calendar ? (calendar.provider === 'google' ? 'Google' : 'Outlook') : 'Off'}
          </span>
        </button>
        <button className="nav-item quiet cal-link" onClick={() => setGeminiOpen(true)}>
          <Icon name="sparkles" />
          <span className="nav-text">Voice &amp; chat</span>
          <span
            className="cal-provider"
            title={`Voice: ${settings.geminiKey ? 'Gemini' : 'off'} · Typed chat: ${agentEngine === 'custom' ? chatProvider : settings.geminiKey ? 'Gemini' : 'off'}`}
          >
            <span className={'cal-dot' + (settings.geminiKey || agentEngine === 'custom' ? ' on' : '')} />
            {agentEngine === 'custom' ? (settings.geminiKey ? `Gemini · ${chatProvider}` : chatProvider) : settings.geminiKey ? 'Gemini' : 'Off'}
          </span>
        </button>
          </div>
          <div className="settings-group">
            <button className="ghost-btn drawer-close" onClick={closeSettings}>
              Close settings
            </button>
            <span className="settings-build" title="When the build running here was made">
              Build {buildLabel()}
            </span>
          </div>
        </div>
      )}
      </div>
      </div>
      {calOpen && <CalendarSettings onClose={() => setCalOpen(false)} />}
      {syncOpen && <AccountSettings onClose={() => setSyncOpen(false)} />}
      {geminiOpen && <AssistantSettings onClose={() => setGeminiOpen(false)} />}
    </aside>
  )
}
