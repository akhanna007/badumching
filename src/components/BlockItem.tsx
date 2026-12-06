import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { WEEKDAYS, goalMarkerOf, type Align, type Block, type BlockType, type RoutineDay } from '../types'
import { newBlock, sameLoc, TAG_COLORS, useStore, type Loc } from '../store'
import { goalHue, goals as goalsOf, goalStats, isGoalsList, readout, type Goal } from '../goals'
import { asOneBlock } from '../paste'

/**
 * On a social page a post is one piece of writing, in a lane or on a day, so a paste of several
 * paragraphs stays one block with line breaks; everywhere else the lines become items, the way a
 * brain dump wants. A day on a page's calendar is not a social page.
 */
function useOnSocialPage(loc?: Loc): boolean {
  return useStore((s) => {
    if (loc?.kind !== 'list' && loc?.kind !== 'schedule') return false
    return s.data.lists.find((l) => l.id === loc.listId)?.kind === 'social'
  })
}

/** A calendar block is offered on a page that reads as a document, until the page has one. */
function useCalendarOffered(loc?: Loc): boolean {
  return useStore((s) => {
    if (loc?.kind !== 'list') return false
    const list = s.data.lists.find((l) => l.id === loc.listId)
    return !!list && canHoldCalendar(list) && !holdsCalendar(list.items)
  })
}
import { GoalAdd, GoalBody } from './GoalBody'
import { fileToDataUrl, imageFiles } from '../images'
import { TableBlock } from './TableBlock'
import { CalendarBlock } from './CalendarBlock'
import { canHoldCalendar, holdsCalendar } from '../months'
import { carryCount, repeatLabel, routineDays, WEEKDAY_KEYS } from '../week'
import { formatMinutes, stripDuration } from '../capacity'
import { isBlankHtml, looksLikeUrl, normalizeUrl, plainText, textLength } from '../text'
import { parseClipboard, type Pasted } from '../paste'
import { caretAtEnd, caretAtStart, caretOnEdgeLine, moveCaretVertically, placeCaret, splitAtCaret } from '../caret'
import { isEnter } from '../keys'

export const DRAG_TYPE = 'application/x-badumching-todo'

/** Where the pointer took hold of the row being dragged, from its left edge; a drop reads depth from it. */
export const dragGrab = { dx: 0 }

/**
 * True inside a page that reads as a document: new lines are paragraphs, Enter on an empty list
 * item leaves the list, Backspace at the start of a line joins it to the one above.
 */
export const DocContext = createContext(false)

const LIST_TYPES: BlockType[] = ['todo', 'bullet', 'number']
const isListType = (t: BlockType) => LIST_TYPES.includes(t)

/** A block ready for the store, from a parsed paste. */
export function toBlock(p: Pasted): Block {
  const b = newBlock(p.type, p.text)
  if (p.type === 'todo') b.done = !!p.done
  if (p.src) b.src = p.src
  if (p.rows) b.rows = p.rows
  if (p.header) b.header = true
  if (p.children?.length) b.children = p.children.map(toBlock)
  return b
}

/** Pictures still being prepared, by block id: the block is on the page already, with a shimmer where the picture will land. */
export const pendingImages = new Set<string>()

/** Prepare a picture for the block `id`; it lands in the block when ready, wherever the block is by then. */
export function startImage(file: File, id: string) {
  pendingImages.add(id)
  void fileToDataUrl(file)
    .then((src) => useStore.getState().setImage(id, src))
    .catch(() => undefined)
    .finally(() => {
      pendingImages.delete(id)
      // The block is on the page with nothing in it yet; a render shows the picture (or clears the shimmer).
      useStore.setState({})
    })
}

/** Image blocks for pictures pasted as files: they go in at once, and fill in as each is prepared. */
export function imageBlocks(files: File[]): Block[] {
  return files.map((f) => {
    const b = newBlock('image')
    startImage(f, b.id)
    return b
  })
}

/** What a new line after this one should be: lists continue, everything else goes back to text. */
const nextTypeAfter = (type: BlockType): BlockType =>
  type === 'h1' || type === 'h2' || type === 'image' || type === 'table' || type === 'rule' || type === 'calendar' ? 'text' : type

/** "---" on a line of its own (any number of dashes, nothing else) turns the line into a divider. */
const RULE_TYPED = /^-{3,}$/
/** Kinds that hold something other than a line of text; typing "---" into one is left alone. */
const KEEPS_SHAPE = (type: BlockType) => type === 'image' || type === 'table' || type === 'goal' || type === 'rule' || type === 'calendar'
/** Kinds with no line of text to join to or from: a line above or below them stays its own. */
const NO_TEXT = (type: BlockType) => type === 'table' || type === 'calendar' || type === 'rule'
/** Kinds a line becomes from the slash menu by replacing it outright, since they carry no text. */
type Shape = 'rule' | 'calendar'

/** ⌘⌥0/1/2 for text and headings, ⌘⇧7/8/9 for numbered, bulleted and to-do lists (as in Docs). */
function shortcutType(e: KeyboardEvent<HTMLElement>): BlockType | null {
  if (!(e.metaKey || e.ctrlKey)) return null
  if (e.altKey && !e.shiftKey) {
    if (e.code === 'Digit0') return 'text'
    if (e.code === 'Digit1') return 'h1'
    if (e.code === 'Digit2') return 'h2'
  }
  if (e.shiftKey && !e.altKey) {
    if (e.code === 'Digit7') return 'number'
    if (e.code === 'Digit8') return 'bullet'
    if (e.code === 'Digit9') return 'todo'
  }
  return null
}

/** ⌘⇧L / ⌘⇧E / ⌘⇧R set the alignment (as in Docs); null when the key is something else. */
function shortcutAlign(e: KeyboardEvent<HTMLElement>): { align: Align | undefined } | null {
  if (!(e.metaKey || e.ctrlKey) || !e.shiftKey || e.altKey) return null
  if (e.code === 'KeyL') return { align: undefined }
  if (e.code === 'KeyE') return { align: 'center' }
  if (e.code === 'KeyR') return { align: 'right' }
  return null
}

/** Plain paragraphs pasted into a list item take the list's kind, as they would in a document. */
export function adoptType(pasted: Pasted[], host: BlockType): Pasted[] {
  if (!isListType(host)) return pasted
  return pasted.map((p) => (p.type === 'text' ? { ...p, type: host } : p))
}

export const TYPE_OPTIONS: { type: BlockType; label: string; keywords: string }[] = [
  { type: 'todo', label: 'To-do', keywords: 'todo task check' },
  { type: 'bullet', label: 'Bulleted list', keywords: 'bullet list ul' },
  { type: 'number', label: 'Numbered list', keywords: 'number numbered ordered list ol 1.' },
  { type: 'toggle', label: 'Toggle list', keywords: 'toggle collapse dropdown' },
  { type: 'h1', label: 'Heading 1', keywords: 'h1 heading title big' },
  { type: 'h2', label: 'Heading 2', keywords: 'h2 heading subtitle' },
  { type: 'text', label: 'Text', keywords: 'text plain paragraph' },
  { type: 'rule', label: 'Divider', keywords: 'divider rule hr line separator ---' },
]

/** Offered only on the goals page. */
const GOAL_OPTION = { type: 'goal' as BlockType, label: 'Goal', keywords: 'goal objective aim' }
/** Offered on a page that reads as a document, until it has one. */
const CALENDAR_OPTION = { type: 'calendar' as BlockType, label: 'Calendar', keywords: 'calendar month dates days schedule' }

/** "#query" just before the caret: the goal picker's filter, or null when there is none. */
function goalQueryIn(plain: string): string | null {
  const m = /(^|\s)#([^\s#]*)$/.exec(plain)
  // A lone "#" at the start is the heading shortcut, not a goal.
  if (!m || (m.index === 0 && m[2] === '')) return null
  return m[2].toLowerCase()
}

// Typed at the start of a block, followed by a space.
const MD_SHORTCUTS: [RegExp, BlockType][] = [
  [/^##$/, 'h2'],
  [/^#$/, 'h1'],
  [/^[-*]$/, 'bullet'],
  [/^1[.)]$/, 'number'],
  [/^\[ ?\]$/, 'todo'],
  [/^>$/, 'toggle'],
]

const focusEnd = (el: HTMLElement) => placeCaret(el, 'end')

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const escAttr = (s: string) => esc(s).replace(/"/g, '&quot;')

/** Follow a link inside a block: any plain click opens it in a new tab; ⌥-click just places the caret. */
function openLinkOnClick(e: React.MouseEvent<HTMLElement>) {
  const anchor = (e.target as HTMLElement).closest('a')
  if (!anchor || !e.currentTarget.contains(anchor) || e.altKey) return
  // A drag that ended on the link was a selection, not a click to follow.
  const sel = window.getSelection()
  if (sel && !sel.isCollapsed) return
  const href = anchor.getAttribute('href') ?? ''
  if (!/^(https?:|mailto:)/i.test(href)) return
  e.preventDefault()
  window.open(href, '_blank', 'noopener')
}

function parseQuickAdd(raw: string, fallback: BlockType): { type: BlockType; text: string } {
  if (RULE_TYPED.test(raw)) return { type: 'rule', text: '' }
  if (raw.startsWith('## ')) return { type: 'h2', text: raw.slice(3) }
  if (raw.startsWith('# ')) return { type: 'h1', text: raw.slice(2) }
  if (raw.startsWith('- ') || raw.startsWith('* ')) return { type: 'bullet', text: raw.slice(2) }
  if (/^1[.)] /.test(raw)) return { type: 'number', text: raw.slice(3) }
  if (raw.startsWith('> ')) return { type: 'toggle', text: raw.slice(2) }
  if (raw.startsWith('[] ') || raw.startsWith('[ ] ')) {
    return { type: 'todo', text: raw.slice(raw.indexOf(']') + 2) }
  }
  return { type: fallback, text: raw }
}

interface AddBlockProps {
  loc: Loc
  parentId?: string
  /** Block type created for plain text (markdown prefixes still win). */
  defaultType?: BlockType
  placeholder?: string
  /** Extra properties every block added here starts with (a social post's stage, say). */
  extra?: Partial<Block>
}

export function AddBlock({ loc, parentId, defaultType = 'todo', placeholder = '+ Add', extra }: AddBlockProps) {
  const addBlock = useStore((s) => s.addBlock)
  const insertBlocks = useStore((s) => s.insertBlocks)
  const [text, setText] = useState('')
  const social = useOnSocialPage(loc)

  return (
    <input
      className="add-input"
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        const v = e.target.value
        // Three dashes on their own: a divider goes in at once, and the field waits for the next item.
        if (RULE_TYPED.test(v.trim())) {
          addBlock(loc, '', 'rule', parentId)
          setText('')
          return
        }
        setText(v)
      }}
      onKeyDown={(e) => {
        if (isEnter(e) && text.trim()) {
          const parsed = parseQuickAdd(text.trim(), defaultType)
          // "Write the docs 2h" → a to-do that will take two hours.
          const timed = parsed.type === 'todo' ? stripDuration(parsed.text) : { text: parsed.text }
          addBlock(loc, esc(timed.text), parsed.type, parentId, timed.minutes || extra ? { ...extra, ...(timed.minutes ? { minutes: timed.minutes } : {}) } : undefined)
          setText('')
        }
        if (e.key === 'ArrowUp' && e.currentTarget.selectionStart === 0) {
          if (moveCaretVertically(e.currentTarget, 'up')) e.preventDefault()
        }
      }}
      onPaste={(e) => {
        const files = imageFiles(e.clipboardData)
        if (files.length) {
          e.preventDefault()
          insertBlocks(loc, undefined, imageBlocks(files), parentId, false)
          return
        }
        // On a social page several paragraphs are one post, kept together with line breaks.
        if (social) {
          const one = asOneBlock(e.clipboardData)
          if (one && one.includes('<br>')) {
            e.preventDefault()
            addBlock(loc, (text.trim() ? esc(text.trim()) + '<br>' : '') + one, defaultType, parentId, extra)
            setText('')
            return
          }
        }
        // Several lines, a formatted line, a picture or a table become items straight away; one plain
        // line is typed into the field as usual.
        const pasted = parseClipboard(e.clipboardData)
        const [first] = pasted
        if (!first) return
        const plainLine =
          pasted.length === 1 && !first.children?.length && first.type !== 'image' && first.type !== 'table' && !/<[a-z]/i.test(first.text)
        if (plainLine) return
        e.preventDefault()
        const blocks = adoptType(pasted, defaultType).map(toBlock)
        if (text.trim()) blocks.unshift(newBlock(defaultType, esc(text.trim())))
        insertBlocks(loc, undefined, blocks, parentId, false)
        setText('')
      }}
    />
  )
}

/**
 * The line under a page's last block, where a document keeps going: whatever is typed or pasted
 * into it becomes real blocks, and the caret carries on in them.
 */
/** The time a calendar import writes ahead of a meeting's title, with the space after it. */
const TIME_PREFIX = /^<b>[^<]*<\/b>\s*/

export function AddLine({ loc, parentId, placeholder = '' }: { loc: Loc; parentId?: string; placeholder?: string }) {
  const insertBlocks = useStore((s) => s.insertBlocks)
  const ref = useRef<HTMLDivElement>(null)

  const handOff = (blocks: Block[]) => {
    const el = ref.current!
    el.innerHTML = ''
    insertBlocks(loc, undefined, blocks, parentId)
  }

  return (
    <div
      ref={ref}
      className={'add-line' + (placeholder ? ' first' : '')}
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholder}
      onInput={(e) => {
        if ((e.nativeEvent as InputEvent).isComposing) return
        const html = ref.current!.innerHTML
        if (isBlankHtml(html)) {
          if (html) ref.current!.innerHTML = ''
          return
        }
        handOff([newBlock('text', html)])
      }}
      onCompositionEnd={() => {
        const html = ref.current!.innerHTML
        if (!isBlankHtml(html)) handOff([newBlock('text', html)])
      }}
      onKeyDown={(e) => {
        if (isEnter(e) && !e.shiftKey) {
          e.preventDefault()
          handOff([newBlock('text')])
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          if (moveCaretVertically(e.currentTarget, 'up')) e.preventDefault()
        }
      }}
      onPaste={(e) => {
        e.preventDefault()
        const files = imageFiles(e.clipboardData)
        if (files.length) return handOff(imageBlocks(files))
        const text = e.clipboardData.getData('text/plain')
        const url = looksLikeUrl(text) ? normalizeUrl(text) : null
        if (url) return handOff([newBlock('text', `<a href="${escAttr(url)}">${esc(text.trim())}</a>`)])
        const pasted = parseClipboard(e.clipboardData)
        if (pasted.length) handOff(pasted.map(toBlock))
      }}
    />
  )
}

/** Lengths the handle menu offers for a to-do; picking the current one clears it. */
const TAKES = [15, 30, 60, 120, 240]

/** The week's days as short chips for the handle menu; the weekend is one. */
const DAY_CHIPS: { day: RoutineDay; label: string }[] = [
  ...WEEKDAYS.map((w) => ({ day: w.key as RoutineDay, label: w.label.slice(0, 3) })),
  { day: 'weekend', label: 'Wknd' },
]

/** A row of the handle menu that unfolds its options in place, so the menu stays short until one is wanted. */
function Fold({
  label,
  current,
  open,
  onToggle,
  children,
}: {
  label: string
  /** What is set now, shown while folded. */
  current?: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <>
      <button className={'menu-fold' + (open ? ' open' : '')} aria-expanded={open} onClick={onToggle}>
        <span>{label}</span>
        {current && !open && <span className="menu-current">{current}</span>}
        <svg className="menu-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M3.5 2l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && <div className="menu-fold-body">{children}</div>}
    </>
  )
}

/**
 * Where a block can be sent from the handle menu: the week (its Notes section, the parking spot
 * for anything not yet on a day) and every page that holds items, except where the block already is.
 */
function destinations(from: Loc): { label: string; loc: Loc }[] {
  const out: { label: string; loc: Loc }[] = []
  const notes: Loc = { kind: 'day', day: 'notes' }
  if (!sameLoc(from, notes)) out.push({ label: 'This Week', loc: notes })
  for (const l of useStore.getState().data.lists) {
    if (l.kind === 'journal' || l.kind === 'gantt' || l.kind === 'social' || l.kind === 'checkin') continue
    if ('listId' in from && from.listId === l.id) continue
    const loc: Loc | null =
      l.kind === 'board'
        ? l.columns?.[0]
          ? { kind: 'column', listId: l.id, columnId: l.columns[0].id }
          : null
        : { kind: 'list', listId: l.id }
    if (loc) out.push({ label: l.name, loc })
  }
  return out
}

interface Props {
  block: Block
  siblings: Block[]
  loc?: Loc // absent → read-only (archive)
  parentId?: string
  /** Extra content rendered inside the block, under the text row (e.g. board card fields). */
  footer?: ReactNode
  /** Leave nested blocks out of this rendering; something else (an idea's modal) shows them. */
  hideChildren?: boolean
  /** Pick the block up from anywhere on its row except the text, not only the handle. */
  grabAnywhere?: boolean
  /** Extra classes on the row, for a host that styles blocks by their state (a social post's stage). */
  className?: string
}

export function BlockItem({ block, siblings, loc, parentId, footer, hideChildren, grabAnywhere, className }: Props) {
  const insertAfter = useStore((s) => s.insertAfter)
  const insertBlocks = useStore((s) => s.insertBlocks)
  const spliceAfter = useStore((s) => s.spliceAfter)
  const mergeBlocks = useStore((s) => s.mergeBlocks)
  const updateBlock = useStore((s) => s.updateBlock)
  const indentBlock = useStore((s) => s.indentBlock)
  const outdentBlock = useStore((s) => s.outdentBlock)
  const convertBlock = useStore((s) => s.convertBlock)
  const convertMany = useStore((s) => s.convertMany)
  const deleteBlock = useStore((s) => s.deleteBlock)
  const setRepeat = useStore((s) => s.setRepeat)
  const shiftBlock = useStore((s) => s.shiftBlock)
  const focusId = useStore((s) => s.focusId)
  const focusAt = useStore((s) => s.focusAt)
  const setFocus = useStore((s) => s.setFocus)
  const clearFocus = useStore((s) => s.clearFocus)
  const selected = useStore((s) => s.selected)
  const toggleSelect = useStore((s) => s.toggleSelect)
  const selectRange = useStore((s) => s.selectRange)
  const setSelection = useStore((s) => s.setSelection)
  const setDoneMany = useStore((s) => s.setDoneMany)
  const clearSelection = useStore((s) => s.clearSelection)
  const moveMany = useStore((s) => s.moveMany)
  const notify = useStore((s) => s.notify)
  const [draggable, setDraggable] = useState(false)
  const [menuQuery, setMenuQuery] = useState<string | null>(null)
  const [menuIndex, setMenuIndex] = useState(0)
  const [typeMenu, setTypeMenu] = useState(false)
  const [fold, setFold] = useState<'goal' | 'move' | 'duration' | 'repeat' | null>(null)
  const [goalQuery, setGoalQuery] = useState<string | null>(null)
  const [goalIndex, setGoalIndex] = useState(0)
  const editorRef = useRef<HTMLDivElement>(null)
  const doc = useContext(DocContext)
  const social = useOnSocialPage(loc)
  const goalMarker = useStore((s) => goalMarkerOf(s.data.settings.goalMarker))
  const onGoalsPage = useStore((s) => loc?.kind === 'list' && isGoalsList(s.data, loc.listId))
  const calendarOffered = useCalendarOffered(loc)
  const hideTimes = useStore((s) => !!s.data.settings.hideMeetingTimes)
  // An imported meeting keeps its time in the text as a leading <b>. With times hidden the editor shows the
  // title alone, because a hidden element inside contentEditable throws the browser's editing commands off
  // (a link applied beside one came out empty), and the time goes back on ahead of whatever is saved.
  const hiddenTime = hideTimes && block.eventId ? (TIME_PREFIX.exec(block.text)?.[0] ?? '') : ''
  const shownText = hiddenTime ? block.text.slice(hiddenTime.length) : block.text
  const withTime = (html: string) => hiddenTime + html
  const allGoals = useStore((s) => goalsOf(s.data))
  const routine = useStore((s) => (block.routineId ? s.data.routines.find((r) => r.id === block.routineId) : undefined))
  const repeats = routine ? `Repeats ${repeatLabel(routine)}` : 'Repeats every weekday'
  const customDays = routine?.repeat === 'custom' ? routineDays(routine) : []
  const goalReadout = useStore((s) => (block.type === 'goal' ? readout(goalStats(s.data.week, s.data.archive, block.id)) : ''))

  const readOnly = !loc
  // A goal's own items sit right under it, so they don't repeat its name.
  const goal = block.goalId && parentId !== block.goalId ? allGoals.find((g) => g.id === block.goalId) : undefined
  const typeOptions = [...TYPE_OPTIONS, ...(onGoalsPage ? [GOAL_OPTION] : []), ...(calendarOffered ? [CALENDAR_OPTION] : [])]
  /** Anything but a goal can point at one, once there are goals to point at. */
  const canLink = !readOnly && allGoals.length > 0 && block.type !== 'goal'
  const isSelected = selected.some((r) => r.id === block.id)
  const weeks = carryCount(block)
  const carriedTitle = weeks > 1 ? `Carried over ${weeks} weeks running` : 'Carried over from last week'
  // Only a day's own top-level to-dos can repeat; events and Notes items can't.
  const canRepeat =
    !readOnly && loc.kind === 'day' && loc.day !== 'notes' && block.type === 'todo' && !parentId && !block.eventId

  useEffect(() => {
    if (!typeMenu) return
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.type-menu, .grip')) setTypeMenu(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [typeMenu])

  // The menu opens folded each time.
  if (!typeMenu && fold !== null) setFold(null)

  // The editor is uncontrolled: seed its HTML, and re-sync only while it isn't
  // being typed in (a recurring to-do's text can change from another day).
  // Re-rendering from props while focused would reset the caret on every keystroke.
  useEffect(() => {
    const el = editorRef.current
    if (el && document.activeElement !== el && el.innerHTML !== shownText) el.innerHTML = shownText
  }, [shownText])

  useEffect(() => {
    if (focusId === block.id && editorRef.current) {
      const el = editorRef.current
      // A caret request follows a change made on the block's behalf (a merge, a paste), so the text
      // is brought up to date first even while the block is the one being typed in.
      if (el.innerHTML !== shownText) el.innerHTML = shownText
      placeCaret(el, focusAt ?? 'end')
      clearFocus()
      // A "/" typed on the page's trailing line arrives here as this block's text: open the menu for it.
      const plain = el.textContent ?? ''
      if (plain.startsWith('/')) {
        setMenuQuery(plain.slice(1).trim().toLowerCase())
        setMenuIndex(0)
      }
    }
  }, [focusId, focusAt, block.id, shownText, clearFocus])

  const menuOptions =
    menuQuery === null
      ? []
      : typeOptions.filter(
          (o) => o.label.toLowerCase().includes(menuQuery) || o.keywords.includes(menuQuery),
        )
  const goalOptions = goalQuery === null ? [] : allGoals.filter((g) => g.name.toLowerCase().includes(goalQuery))

  /** Point this item at a goal (or at none). From the picker under the text, the "#query" typed for it goes. */
  const linkGoal = (g: Goal | null, typed = false) => {
    if (!loc) return
    const el = editorRef.current!
    const patch: Partial<Block> = { goalId: g?.id }
    let caret: number | null = null
    if (typed) {
      // The "#query" sits just before the caret; it goes, and the caret stays where it was.
      const { before, after } = splitAtCaret(el)
      // The space before it goes too, unless it is the only thing keeping two words apart.
      const bare = before.replace(/#[^\s#<&]*$/, '')
      const head = isBlankHtml(after) || /^(?:\s|&nbsp;|<)/.test(after) ? bare.replace(/(?:&nbsp;|\s)+$/, '') : bare
      el.innerHTML = head + after
      patch.text = withTime(el.innerHTML)
      caret = textLength(head)
    }
    updateBlock(loc, block.id, patch, parentId)
    setGoalQuery(null)
    setTypeMenu(false)
    if (caret !== null) placeCaret(el, caret)
  }

  /**
   * This line becomes a divider or a calendar (its text, "---" or "/divider", goes), and the caret
   * moves on to a fresh line under it. Anything nested under the line follows the new block rather
   * than vanishing inside it.
   */
  const becomeShape = (type: Shape) => {
    if (!loc) return
    const el = editorRef.current!
    el.innerHTML = ''
    setMenuQuery(null)
    setGoalQuery(null)
    const next = newBlock('text')
    const patch: Partial<Block> = { type, text: '', done: undefined, minutes: undefined, children: undefined }
    spliceAfter(loc, block.id, patch, [...(block.children ?? []), next], parentId, { id: next.id, at: 0 })
  }

  // From the slash menu: the block is new, so drop the "/query" text.
  const applyType = (type: BlockType) => {
    if (!loc) return
    if (type === 'rule' || type === 'calendar') {
      becomeShape(type)
      return
    }
    const el = editorRef.current!
    el.innerHTML = ''
    updateBlock(loc, block.id, { text: '' }, parentId)
    convertBlock(loc, block.id, type, parentId)
    setMenuQuery(null)
    focusEnd(el)
  }

  // From the handle's Move to menu: this block, or the whole selection it is part of.
  const moveTo = (to: Loc, label: string) => {
    if (!loc) return
    const refs = isSelected && selected.length > 1 ? selected : [{ id: block.id, loc, parentId }]
    moveMany(refs, to)
    clearSelection()
    setTypeMenu(false)
    notify(refs.length === 1 ? `Moved to ${label}` : `Moved ${refs.length} items to ${label}`)
  }

  // From the handle's Turn into menu: keep text; apply to the whole selection.
  const turnInto = (type: BlockType) => {
    if (!loc) return
    if (isSelected && selected.length > 1) {
      convertMany(selected, type)
      clearSelection()
    } else {
      convertBlock(loc, block.id, type, parentId)
    }
    setTypeMenu(false)
  }

  const onInput = () => {
    if (!loc) return
    const el = editorRef.current!
    const plain = el.textContent ?? ''
    if (RULE_TYPED.test(plain.trim()) && !KEEPS_SHAPE(block.type)) {
      becomeShape('rule')
      return
    }
    if (plain.startsWith('/')) {
      setMenuQuery(plain.slice(1).trim().toLowerCase())
      setMenuIndex(0)
    } else if (menuQuery !== null) {
      setMenuQuery(null)
    }
    // A "#query" is typed, so it sits before a caret; a format command's input event arrives with the
    // text still selected, and there is nothing to look for.
    const collapsed = window.getSelection()?.isCollapsed ?? true
    const q = canLink && collapsed ? goalQueryIn(plainText(splitAtCaret(el).before)) : null
    if (q !== null) {
      if (q !== goalQuery) setGoalIndex(0)
      setGoalQuery(q)
    } else if (goalQuery !== null) {
      setGoalQuery(null)
    }
    updateBlock(loc, block.id, { text: withTime(el.innerHTML) }, parentId)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!loc) return
    const el = editorRef.current!
    const plain = el.textContent ?? ''

    if (goalQuery !== null && goalOptions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setGoalIndex((i) => (i + 1) % goalOptions.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setGoalIndex((i) => (i - 1 + goalOptions.length) % goalOptions.length)
        return
      }
      if (isEnter(e) || e.key === 'Tab') {
        e.preventDefault()
        linkGoal(goalOptions[goalIndex] ?? goalOptions[0], true)
        return
      }
      if (e.key === 'Escape') {
        setGoalQuery(null)
        return
      }
    }

    if (menuQuery !== null && menuOptions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setMenuIndex((i) => (i + 1) % menuOptions.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setMenuIndex((i) => (i - 1 + menuOptions.length) % menuOptions.length)
        return
      }
      if (isEnter(e) || e.key === 'Tab') {
        e.preventDefault()
        applyType(menuOptions[menuIndex].type)
        return
      }
      if (e.key === 'Escape') {
        setMenuQuery(null)
        return
      }
    }

    if (e.key === ' ') {
      const hit = MD_SHORTCUTS.find(([re]) => re.test(plain))
      if (hit) {
        e.preventDefault()
        applyType(hit[1])
        return
      }
    }

    // ⌥↑ / ⌥↓ (Alt on Windows) moves the block a place up or down among its siblings.
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      shiftBlock(loc, block.id, e.key === 'ArrowUp' ? -1 : 1, parentId)
      setFocus(block.id)
      return
    }

    // Plain ↑ / ↓ on the first or last line step into the line above or below.
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      if (moveCaretVertically(el, e.key === 'ArrowUp' ? 'up' : 'down')) e.preventDefault()
      return
    }

    // ⇧↓ / ⇧↑ past the edge of the line: text can't be selected across lines, so the lines are.
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const down = e.key === 'ArrowDown'
      if (!caretOnEdgeLine(el, down ? 'bottom' : 'top')) return
      e.preventDefault()
      // The selection bar listens for the same keys once nothing is focused; this press is spent.
      e.stopPropagation()
      const i = siblings.findIndex((b) => b.id === block.id)
      const neighbour = siblings[i + (down ? 1 : -1)]
      const me = { id: block.id, loc, parentId }
      setSelection(neighbour ? [me, { id: neighbour.id, loc, parentId }] : [me])
      el.blur()
      window.getSelection()?.removeAllRanges()
      return
    }

    const shortcut = shortcutType(e)
    if (shortcut) {
      e.preventDefault()
      convertBlock(loc, block.id, shortcut === block.type ? 'text' : shortcut, parentId)
      return
    }
    const aligned = shortcutAlign(e)
    if (aligned) {
      e.preventDefault()
      updateBlock(loc, block.id, { align: aligned.align }, parentId)
      return
    }

    if (e.key === 'Tab') {
      e.preventDefault()
      if (e.shiftKey) {
        if (parentId) {
          outdentBlock(loc, block.id, parentId)
          setFocus(block.id)
        }
      } else if (siblings.findIndex((b) => b.id === block.id) > 0) {
        indentBlock(loc, block.id, parentId)
        setFocus(block.id)
      }
      return
    }

    const index = siblings.findIndex((b) => b.id === block.id)

    // ⌘↩ / Ctrl+Enter is left for the page (a social page opens the idea with it).
    if (isEnter(e) && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      // In a document, Enter on an empty list item steps out of the list: up a level, then to text.
      if (doc && plain === '' && isListType(block.type)) {
        if (parentId) {
          outdentBlock(loc, block.id, parentId)
          setFocus(block.id)
        } else {
          convertBlock(loc, block.id, 'text', parentId)
        }
        return
      }
      const nextType = nextTypeAfter(block.type)
      if (plain !== '' && caretAtStart(el)) {
        // At the very start: a new empty line opens above, and this one stays put with the caret.
        insertBlocks(loc, index, [newBlock(nextType)], parentId, false)
        return
      }
      const { before, after } = splitAtCaret(el, true)
      if (isBlankHtml(after)) {
        insertAfter(loc, block.id, nextType, parentId)
        return
      }
      // Mid-line: the text after the caret goes down to a new line of the same kind (a caption's to text).
      const tail = newBlock(block.type === 'image' ? 'text' : block.type, after)
      el.innerHTML = before
      spliceAfter(loc, block.id, { text: withTime(before) }, [tail], parentId, { id: tail.id, at: 0 })
      return
    }

    if (e.key === 'Backspace' && !e.metaKey && !e.altKey && !e.ctrlKey) {
      if (plain === '') {
        // Empty: the line goes, and the caret lands at the end of the one above.
        const prev = siblings[index - 1]
        if (!prev && !parentId) {
          // The first line of a page is not deleted, only turned back into text.
          if (block.type !== 'text' && block.type !== 'h1' && block.type !== 'h2') {
            e.preventDefault()
            convertBlock(loc, block.id, 'text', parentId)
          }
          return
        }
        e.preventDefault()
        if (!prev && parentId) {
          outdentBlock(loc, block.id, parentId)
          setFocus(block.id)
          return
        }
        // Under a divider: the divider goes and this line stays, so the caret has somewhere to be.
        if (prev.type === 'rule') {
          deleteBlock(loc, prev.id, parentId)
          return
        }
        deleteBlock(loc, block.id, parentId)
        setFocus(prev.id)
        return
      }
      // At the start of a line under a divider, anywhere: the divider goes.
      if (siblings[index - 1]?.type === 'rule' && caretAtStart(el)) {
        e.preventDefault()
        deleteBlock(loc, siblings[index - 1].id, parentId)
        return
      }
      if (!doc || !caretAtStart(el)) return
      // At the start of a line in a document: a list item becomes text first, then text joins the line
      // above. Under a table or a calendar there is no line to join, so the caret stays where it is.
      e.preventDefault()
      if (block.type !== 'text') {
        convertBlock(loc, block.id, 'text', parentId)
        setFocus(block.id, 0)
      } else if (index > 0) {
        if (!NO_TEXT(siblings[index - 1].type)) mergeBlocks(loc, block.id, parentId)
      } else if (parentId) {
        outdentBlock(loc, block.id, parentId)
        setFocus(block.id, 0)
      }
      return
    }

    // Forward delete at the end of a line pulls the next line up onto it.
    if (e.key === 'Delete' && doc && !e.metaKey && !e.altKey && !e.ctrlKey && caretAtEnd(el)) {
      const next = siblings[index + 1]
      if (!next || next.children?.length) return
      e.preventDefault()
      if (next.type === 'rule') deleteBlock(loc, next.id, parentId)
      else if (!NO_TEXT(next.type) && next.type !== 'image') mergeBlocks(loc, next.id, parentId)
    }
  }

  /**
   * Paste: one flat block goes in at the caret, keeping the line as it is (an empty line takes the
   * pasted block's kind). Several blocks: the first joins this line at the caret, the rest follow as
   * lines of their own, and whatever sat after the caret ends up at the end of the last one.
   */
  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (!loc) return
    e.preventDefault()
    const el = editorRef.current!
    const files = imageFiles(e.clipboardData)
    if (files.length) {
      // Pictures land under this line; an empty line becomes the first of them.
      const empty = (el.textContent ?? '').trim() === '' && block.type === 'text'
      if (empty) {
        const [first, ...rest] = files
        startImage(first, block.id)
        spliceAfter(loc, block.id, { type: 'image', src: '' }, imageBlocks(rest), parentId)
      } else {
        spliceAfter(loc, block.id, {}, imageBlocks(files), parentId)
      }
      return
    }
    const text = e.clipboardData.getData('text/plain')
    const url = looksLikeUrl(text) ? normalizeUrl(text) : null
    if (url) {
      // A pasted URL links the selected text, or drops in as a link of its own.
      const sel = window.getSelection()
      if (sel && !sel.isCollapsed) document.execCommand('createLink', false, url)
      else document.execCommand('insertHTML', false, `<a href="${escAttr(url)}">${esc(text.trim())}</a>`)
      return
    }
    // On a social page several paragraphs are one post: they go in here, with line breaks, as one.
    if (social) {
      const one = asOneBlock(e.clipboardData)
      if (one && one.includes('<br>')) {
        document.execCommand('insertHTML', false, one)
        return
      }
    }
    const pasted = adoptType(parseClipboard(e.clipboardData), block.type)
    if (!pasted.length) return
    const [first, ...rest] = pasted
    const empty = (el.textContent ?? '').trim() === ''

    if (pasted.length === 1 && !first.children?.length) {
      if (empty && first.type !== block.type) {
        el.innerHTML = first.text
        const { id: _id, ...patch } = toBlock(first)
        spliceAfter(loc, block.id, patch, [], parentId)
      } else {
        document.execCommand('insertHTML', false, first.text)
      }
      return
    }

    const { before, after } = splitAtCaret(el, true)
    const tail = rest.map(toBlock)
    let focus: { id: string; at: number | null } | undefined
    if (!isBlankHtml(after)) {
      const last = tail[tail.length - 1]
      if (last) {
        focus = { id: last.id, at: textLength(last.text) }
        last.text += after
      } else {
        tail.push(newBlock(block.type, after))
        focus = { id: tail[0].id, at: 0 }
      }
    }
    const head = (isBlankHtml(before) ? '' : before) + first.text
    const patch: Partial<Block> = { text: withTime(head) }
    if (empty && first.type !== block.type) {
      patch.type = first.type
      patch.done = first.type === 'todo' ? !!first.done : undefined
      if (first.src) patch.src = first.src
      if (first.rows) patch.rows = first.rows
      if (first.header) patch.header = true
    }
    if (first.children?.length) patch.children = [...(block.children ?? []), ...first.children.map(toBlock)]
    el.innerHTML = head
    spliceAfter(loc, block.id, patch, tail, parentId, focus ?? (tail.length ? undefined : { id: block.id, at: null }))
  }

  const children = block.children ?? []
  const alignClass = block.align ? ' align-' + block.align : ''
  const editor = (
    <div
      ref={editorRef}
      className={'block-text ' + block.type + (block.type === 'image' ? ' caption' : '') + alignClass}
      style={block.type === 'goal' ? ({ '--goal': goalHue(block) } as CSSProperties) : undefined}
      contentEditable={!readOnly}
      suppressContentEditableWarning
      onInput={onInput}
      onKeyDown={onKeyDown}
      onBlur={() => {
        setMenuQuery(null)
        setGoalQuery(null)
      }}
      onClick={openLinkOnClick}
      onPaste={onPaste}
    />
  )

  return (
    <li
      className={'block type-' + block.type + (block.done ? ' done' : '') + (block.eventId ? ' event' : '') + (className ? ' ' + className : '')}
      data-block-id={block.id}
      data-ref={loc ? JSON.stringify({ id: block.id, loc, parentId }) : undefined}
      // A selected row can be picked up anywhere, not only by its handle.
      draggable={draggable || isSelected}
      onDragStart={(e) => {
        if (!loc) return
        e.stopPropagation()
        // Dragging one of several selected blocks brings the whole selection along.
        const refs = isSelected && selected.length > 1 ? selected : undefined
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ loc, id: block.id, parentId, refs }))
        e.dataTransfer.effectAllowed = 'move'
        dragGrab.dx = e.clientX - e.currentTarget.getBoundingClientRect().left
        if (refs) {
          const badge = document.createElement('div')
          badge.className = 'drag-badge'
          badge.textContent = `${refs.length} items`
          document.body.appendChild(badge)
          e.dataTransfer.setDragImage(badge, 14, 14)
          setTimeout(() => badge.remove())
        }
      }}
      onDragEnd={() => setDraggable(false)}
      onMouseDown={(e) => {
        if (!grabAnywhere || readOnly) return
        // The text keeps its caret and selection drags; everything else on the row lifts the block.
        if ((e.target as HTMLElement).closest('.block-text, button, input, [contenteditable="true"], .tag-pop')) return
        setDraggable(true)
      }}
      onMouseUp={() => grabAnywhere && setDraggable(false)}
    >
      <div
        className={'block-row' + (isSelected ? ' selected' : '')}
        onMouseDown={(e) => {
          if (readOnly || !(e.shiftKey || e.metaKey || e.ctrlKey)) return
          const target = e.target as HTMLElement
          // The handle has its own selection handling; a caret in this text keeps native ⇧-click.
          if (target.closest('.grip')) return
          if (target.closest('.block-text') && document.activeElement === editorRef.current) return
          e.preventDefault()
          const ref = { id: block.id, loc: loc!, parentId }
          if (e.shiftKey) selectRange(ref)
          else toggleSelect(ref)
        }}
      >
        {!readOnly && (
          <span
            className="grip"
            title="Click to turn into · drag to move or reorder · ⌥↑↓ to nudge · ⇧click to select"
            onMouseDown={() => setDraggable(true)}
            onMouseUp={() => setDraggable(false)}
            onClick={(e) => {
              e.stopPropagation()
              if (e.shiftKey || e.metaKey || e.ctrlKey) {
                const ref = { id: block.id, loc: loc!, parentId }
                if (e.shiftKey) selectRange(ref)
                else toggleSelect(ref)
                return
              }
              if (!isSelected && selected.length) clearSelection()
              setTypeMenu((o) => !o)
            }}
          >
            ⋮⋮
          </span>
        )}
        {goal && goalMarker === 'dot' && (
          <button
            className="goal-dot-mark"
            style={{ background: goal.hue }}
            title={`Goal: ${goal.name}`}
            aria-label={`Goal: ${goal.name}`}
            onClick={() => setTypeMenu(true)}
          />
        )}
        {block.type === 'goal' && (
          <>
            <button
              className={'toggle-caret goal-caret' + (block.collapsed ? '' : ' open')}
              aria-label={block.collapsed ? 'Expand' : 'Collapse'}
              onClick={() => loc && updateBlock(loc, block.id, { collapsed: !block.collapsed }, parentId)}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
                <path d="M4.2 2.2 9.3 6l-5.1 3.8z" />
              </svg>
            </button>
            <span className="goal-dot" style={{ '--goal': goalHue(block) } as CSSProperties} aria-hidden="true" />
          </>
        )}
        {block.type === 'todo' && (
          <button
            className="check"
            disabled={readOnly}
            aria-label={block.done ? 'Mark not done' : 'Mark done'}
            onClick={(e) => {
              if (e.shiftKey || e.metaKey || e.ctrlKey || !loc) return
              // Part of a selection: one checkbox speaks for all of them.
              if (isSelected && selected.length > 1) setDoneMany(selected, !block.done)
              else updateBlock(loc, block.id, { done: !block.done }, parentId)
            }}
          >
            {block.done && (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <path d="M1.5 5.5L4 8l4.5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        )}
        {block.type === 'bullet' && <span className="marker">•</span>}
        {block.type === 'number' && <span className="marker num" aria-hidden="true" />}
        {block.type === 'toggle' && (
          <button
            className={'toggle-caret' + (block.collapsed ? '' : ' open')}
            aria-label={block.collapsed ? 'Expand' : 'Collapse'}
            onClick={() => loc && updateBlock(loc, block.id, { collapsed: !block.collapsed }, parentId)}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
              <path d="M4.2 2.2 9.3 6l-5.1 3.8z" />
            </svg>
          </button>
        )}
        {block.type === 'table' ? (
          <TableBlock block={block} loc={loc} parentId={parentId} />
        ) : block.type === 'calendar' ? (
          <CalendarBlock block={block} loc={loc} parentId={parentId} />
        ) : block.type === 'rule' ? (
          <div
            className="rule-body"
            onClick={() => {
              // A click picks the divider up as a selection, so Backspace or Delete removes it.
              if (readOnly || !loc) return
              setSelection([{ id: block.id, loc, parentId }])
            }}
          >
            <hr className="rule" />
          </div>
        ) : block.type === 'image' ? (
          <div className={'image-body' + alignClass}>
            {!block.src && pendingImages.has(block.id) && <div className="doc-image doc-image-pending" aria-hidden="true" />}
            {block.src && (
              <img
                className="doc-image"
                src={block.src}
                alt=""
                draggable={false}
                onMouseDown={(e) => {
                  // A click on the picture puts the caret in its caption.
                  if (e.shiftKey || e.metaKey || e.ctrlKey) return
                  e.preventDefault()
                  if (editorRef.current) placeCaret(editorRef.current, 'end')
                }}
              />
            )}
            {editor}
          </div>
        ) : (
          <div className={'block-body' + (block.type === 'goal' ? ' goal-head' : '')}>
            {editor}
            {goal && (goalMarker === 'tag' || goalMarker === 'plain') && (
              <button
                className={'goal-tag' + (goalMarker === 'plain' ? ' plain' : '')}
                style={goalMarker === 'tag' ? ({ '--goal': goal.hue } as CSSProperties) : undefined}
                title={`Goal: ${goal.label}`}
                onClick={() => setTypeMenu(true)}
              >
                {goal.name}
              </button>
            )}
            {block.type === 'goal' && <span className="goal-readout">{goalReadout}</span>}
          </div>
        )}
        {block.carried && (
          <span className="carried" title={carriedTitle} aria-label={carriedTitle}>
            <span aria-hidden="true">↺</span>
            {weeks > 1 && <span className="carried-n">{weeks}</span>}
          </span>
        )}
        {block.routineId && (
          <span className="repeat" title={repeats} aria-label={repeats}>
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M13 8a5 5 0 0 1-8.6 3.5M3 8a5 5 0 0 1 8.6-3.5" />
              <path d="M11.5 1.8v2.9h-2.9M4.5 14.2v-2.9h2.9" />
            </svg>
          </span>
        )}
        {!readOnly && (
          <button
            className="remove"
            aria-label="Delete"
            onClick={() => loc && deleteBlock(loc, block.id, parentId)}
          >
            ×
          </button>
        )}
        {typeMenu && (
          <div className="slash-menu type-menu" onMouseDown={(e) => e.stopPropagation()}>
            {/* The days first: sending something to one is what the menu is opened for most. */}
            <div className="menu-row menu-days">
              {DAY_CHIPS.filter((c) => !(loc!.kind === 'day' && loc!.day === c.day)).map((c) => (
                <button key={c.day} onClick={() => moveTo({ kind: 'day', day: c.day }, c.label === 'Wknd' ? 'the weekend' : c.label)}>
                  {c.label}
                </button>
              ))}
            </div>
            <div className="menu-label">
              {isSelected && selected.length > 1 ? `Turn ${selected.length} into` : 'Turn into'}
            </div>
            {typeOptions
              .filter((o) => o.type !== 'rule' && o.type !== 'calendar')
              .map((o) => (
                <button
                  key={o.type}
                  className={o.type === block.type && !(isSelected && selected.length > 1) ? 'sel' : ''}
                  onClick={() => turnInto(o.type)}
                >
                  {o.label}
                </button>
              ))}
            {canLink && !(isSelected && selected.length > 1) && (
              <Fold label="Goal…" current={goal?.name} open={fold === 'goal'} onToggle={() => setFold(fold === 'goal' ? null : 'goal')}>
                {allGoals.map((g) => (
                  <button
                    key={g.id}
                    className={'goal-row' + (block.goalId === g.id ? ' sel' : '')}
                    onClick={() => linkGoal(block.goalId === g.id ? null : g)}
                  >
                    <span className="goal-swatch" style={{ background: g.hue }} aria-hidden="true" />
                    {g.name}
                  </button>
                ))}
                {block.goalId && <button onClick={() => linkGoal(null)}>No goal</button>}
              </Fold>
            )}
            <Fold label="Move to…" open={fold === 'move'} onToggle={() => setFold(fold === 'move' ? null : 'move')}>
              {destinations(loc!).map((d) => (
                <button key={d.label + JSON.stringify(d.loc)} onClick={() => moveTo(d.loc, d.label)}>
                  {d.label}
                </button>
              ))}
            </Fold>
            {block.type === 'todo' && !(isSelected && selected.length > 1) && (
              <Fold
                label="Duration…"
                current={block.minutes ? formatMinutes(block.minutes) : undefined}
                open={fold === 'duration'}
                onToggle={() => setFold(fold === 'duration' ? null : 'duration')}
              >
                <div className="menu-row">
                  {TAKES.map((m) => (
                    <button
                      key={m}
                      className={block.minutes === m ? 'sel' : ''}
                      onClick={() => {
                        updateBlock(loc!, block.id, { minutes: block.minutes === m ? undefined : m }, parentId)
                        setTypeMenu(false)
                      }}
                    >
                      {formatMinutes(m)}
                    </button>
                  ))}
                </div>
              </Fold>
            )}
            {canRepeat && (
              <Fold
                label="Repeat…"
                current={routine ? repeatLabel(routine) : undefined}
                open={fold === 'repeat'}
                onToggle={() => setFold(fold === 'repeat' ? null : 'repeat')}
              >
                <button
                  className={routine?.repeat === 'weekdays' ? 'sel' : ''}
                  onClick={() => {
                    setRepeat(loc!, block.id, 'weekdays')
                    setTypeMenu(false)
                  }}
                >
                  Every weekday
                </button>
                <button
                  className={routine?.repeat === 'custom' ? 'sel' : ''}
                  onClick={() => {
                    // Custom starts from what repeats already: the weekdays, or just this day.
                    if (routine?.repeat !== 'custom') setRepeat(loc!, block.id, routine ? [...WEEKDAY_KEYS] : [])
                  }}
                >
                  Custom
                </button>
                {routine?.repeat === 'custom' && (
                  <div className="menu-row menu-days">
                    {DAY_CHIPS.map((c) => {
                      const on = customDays.includes(c.day)
                      const own = loc!.kind === 'day' && loc!.day === c.day
                      return (
                        <button
                          key={c.day}
                          className={on ? 'sel' : ''}
                          disabled={own}
                          title={own ? 'This one' : undefined}
                          aria-pressed={on}
                          onClick={() => setRepeat(loc!, block.id, on ? customDays.filter((d) => d !== c.day) : [...customDays, c.day])}
                        >
                          {c.label}
                        </button>
                      )
                    })}
                  </div>
                )}
                {routine && (
                  <button
                    onClick={() => {
                      setRepeat(loc!, block.id, false)
                      setTypeMenu(false)
                    }}
                  >
                    Stop repeating
                  </button>
                )}
              </Fold>
            )}
            {block.type === 'goal' && (
              <>
                <div className="menu-label">Colour</div>
                <div className="menu-row goal-colours">
                  {TAG_COLORS.map((c, i) => (
                    <button
                      key={c}
                      className={goalHue(block) === c ? 'sel' : ''}
                      style={{ background: c }}
                      aria-label={`Colour ${i + 1}`}
                      onClick={() => {
                        updateBlock(loc!, block.id, { hue: i }, parentId)
                        setTypeMenu(false)
                      }}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        {goalQuery !== null && goalOptions.length > 0 && (
          <div className="slash-menu goal-pick">
            {goalOptions.map((g, i) => (
              <button
                key={g.id}
                className={'goal-row' + (i === goalIndex ? ' sel' : '')}
                onMouseDown={(e) => {
                  e.preventDefault()
                  linkGoal(g, true)
                }}
              >
                <span className="goal-swatch" style={{ background: g.hue }} aria-hidden="true" />
                {g.label}
              </button>
            ))}
            <div className="menu-hint-row">Enter links it · Esc keeps typing</div>
          </div>
        )}
        {menuQuery !== null && menuOptions.length > 0 && (
          <div className="slash-menu">
            {menuOptions.map((o, i) => (
              <button
                key={o.type}
                className={i === menuIndex ? 'sel' : ''}
                onMouseDown={(e) => {
                  e.preventDefault()
                  applyType(o.type)
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {footer}
      {block.type === 'goal' && loc && !block.collapsed && <GoalBody block={block} />}
      {!hideChildren &&
        (block.type === 'toggle' || block.type === 'goal'
          ? !block.collapsed && (loc !== undefined || children.length > 0)
          : children.length > 0) && (
        <div className={block.type === 'toggle' ? 'toggle-children' : block.type === 'goal' ? 'nest-children goal-children' : 'nest-children'}>
          <ul className="todos">
            {children.map((c) => (
              <BlockItem key={c.id} block={c} siblings={children} loc={loc} parentId={block.id} />
            ))}
          </ul>
          {loc && block.type === 'goal' && <GoalAdd block={block} loc={loc} />}
          {loc && block.type === 'toggle' &&
            (doc ? (
              <AddLine loc={loc} parentId={block.id} placeholder={children.length ? '' : 'Empty toggle'} />
            ) : (
              <AddBlock loc={loc} parentId={block.id} />
            ))}
        </div>
      )}
    </li>
  )
}
