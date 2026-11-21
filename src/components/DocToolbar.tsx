import { useEffect, useRef, useState } from 'react'
import type { Align, Block, BlockType, List } from '../types'
import { findBlock, newBlock, useStore, type BlockRef } from '../store'
import {
  COLORS,
  EDITABLE,
  anchorAt,
  editableRange,
  exec,
  formatState,
  restoreRange,
  toggleCode,
  type FormatState,
} from '../format'
import { normalizeUrl } from '../text'
import { isGoalsList } from '../goals'
import { imageBlocks } from './BlockItem'
import { emptyRows } from './TableBlock'
import { holdsCalendar } from '../months'
import { isEnter } from '../keys'

const STYLES: { type: BlockType; label: string }[] = [
  { type: 'text', label: 'Text' },
  { type: 'h1', label: 'Heading 1' },
  { type: 'h2', label: 'Heading 2' },
  { type: 'bullet', label: 'Bulleted list' },
  { type: 'number', label: 'Numbered list' },
  { type: 'todo', label: 'To-do' },
  { type: 'toggle', label: 'Toggle list' },
]

const LABELS: Partial<Record<BlockType, string>> = { image: 'Image', table: 'Table', goal: 'Goal', rule: 'Divider', calendar: 'Calendar' }

/** Offered only on the goals page. */
const GOAL_STYLE = { type: 'goal' as BlockType, label: 'Goal' }

const NONE: FormatState = { bold: false, italic: false, underline: false, strike: false, code: false, link: false }

type Menu = 'style' | 'color' | 'table' | 'link' | null

const Icon = ({ d, size = 15 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)

const ALIGN: { value: Align | undefined; label: string; d: string }[] = [
  { value: undefined, label: 'Align left', d: 'M2.5 4h11M2.5 8h7M2.5 12h11' },
  { value: 'center', label: 'Align center', d: 'M2.5 4h11M4.5 8h7M2.5 12h11' },
  { value: 'right', label: 'Align right', d: 'M2.5 4h11M6.5 8h7M2.5 12h11' },
]

/**
 * The page's own formatting bar, pinned above the text: what kind of line the caret is on, inline
 * styles, colour, alignment, and what can be put in (a photo, a table). Buttons keep the caret
 * where it is, so what they do lands on the selection.
 */
export function DocToolbar({ list }: { list: List }) {
  const [ref, setRef] = useState<BlockRef | null>(null)
  const block = useStore((s) => (ref ? findBlock(s.data, ref) : undefined))
  const selected = useStore((s) => s.selected)
  const convertBlock = useStore((s) => s.convertBlock)
  const onGoalsPage = useStore((s) => isGoalsList(s.data, list.id))
  const styles = onGoalsPage ? [...STYLES, GOAL_STYLE] : STYLES
  const convertMany = useStore((s) => s.convertMany)
  const updateBlock = useStore((s) => s.updateBlock)
  const spliceAfter = useStore((s) => s.spliceAfter)
  const insertBlocks = useStore((s) => s.insertBlocks)
  const [fmt, setFmt] = useState<FormatState>(NONE)
  const [menu, setMenu] = useState<Menu>(null)
  const [link, setLink] = useState({ url: '', existing: false })
  const [grid, setGrid] = useState({ r: 3, c: 3 })
  const savedRange = useRef<Range | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const linkInput = useRef<HTMLInputElement>(null)
  const bar = useRef<HTMLDivElement>(null)

  // Follow the caret: which block it is in, and what formatting is on there.
  useEffect(() => {
    const follow = (e?: Event) => {
      const at = editableRange()
      const active = document.activeElement
      const host = at?.host ?? (active instanceof HTMLElement && active.matches(EDITABLE) ? active : null)
      if (host?.closest('.doc-body')) {
        const raw = host.closest<HTMLElement>('li.block')?.dataset.ref
        const next = raw ? (JSON.parse(raw) as BlockRef) : null
        setRef((prev) => (prev?.id === next?.id && prev?.parentId === next?.parentId ? prev : next))
        setFmt(formatState())
        return
      }
      // Focus went somewhere else on the page (not the bar itself): no line to act on.
      const target = e?.target
      if (target instanceof Element && !target.closest('.doc-toolbar') && !target.closest('.doc-body')) {
        setRef(null)
        setFmt(NONE)
      }
    }
    document.addEventListener('selectionchange', follow)
    document.addEventListener('focusin', follow)
    return () => {
      document.removeEventListener('selectionchange', follow)
      document.removeEventListener('focusin', follow)
    }
  }, [])

  // Menus fold on a click elsewhere or Escape.
  useEffect(() => {
    if (!menu) return
    const down = (e: MouseEvent) => {
      if (!bar.current?.contains(e.target as Node)) setMenu(null)
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null)
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [menu])

  useEffect(() => {
    if (menu === 'link') linkInput.current?.select()
  }, [menu])

  /** mousedown + preventDefault keeps the caret and selection where they are. */
  const keep = (e: React.MouseEvent) => e.preventDefault()
  const toggle = (m: Menu) => setMenu((cur) => (cur === m ? null : m))

  const setStyle = (type: BlockType) => {
    if (selected.length > 1) convertMany(selected, type)
    else if (ref) convertBlock(ref.loc, ref.id, type, ref.parentId)
    setMenu(null)
  }

  const setAlign = (align: Align | undefined) => ref && updateBlock(ref.loc, ref.id, { align }, ref.parentId)

  const openLink = () => {
    const at = editableRange()
    if (!at) return
    const range = at.range.cloneRange()
    const anchor = anchorAt(range.startContainer)
    // Editing an existing link acts on the whole link, not just the part that was selected.
    if (anchor && at.host.contains(anchor)) range.selectNodeContents(anchor)
    savedRange.current = range
    setLink({ url: anchor?.getAttribute('href') ?? '', existing: !!anchor })
    setMenu('link')
  }
  // ⌘K / Ctrl+K on a selection in the page opens the link field, as it does on the week's floating bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      const at = editableRange()
      if (!at || at.range.collapsed || !at.host.closest('.doc-body')) return
      e.preventDefault()
      openLink()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const applyLink = () => {
    const url = normalizeUrl(link.url)
    restoreRange(savedRange.current)
    if (url) exec('createLink', url)
    else exec('unlink')
    setMenu(null)
  }
  const removeLink = () => {
    restoreRange(savedRange.current)
    exec('unlink')
    setMenu(null)
  }

  /** New blocks go under the caret's line; an empty line gives way to the first of them. */
  const insertAtCaret = (blocks: Block[]) => {
    if (ref && block) {
      if (block.type === 'text' && !block.text.trim() && !block.children?.length) {
        const [first, ...rest] = blocks
        const { id: _id, ...patch } = first
        spliceAfter(ref.loc, ref.id, patch, rest, ref.parentId)
        return
      }
      spliceAfter(ref.loc, ref.id, {}, blocks, ref.parentId)
      return
    }
    insertBlocks({ kind: 'list', listId: list.id }, undefined, blocks)
  }

  const addPhotos = (files: FileList | null) => {
    if (!files?.length) return
    const blocks = imageBlocks([...files].filter((f) => f.type.startsWith('image/')))
    if (blocks.length) insertAtCaret(blocks)
  }

  const addTable = (r: number, c: number) => {
    insertAtCaret([{ ...newBlock('table'), rows: emptyRows(r, c) }])
    setMenu(null)
  }

  /** A divider, with a fresh line under it for the caret. */
  const addRule = () => insertAtCaret([newBlock('rule'), newBlock('text')])

  /** A month calendar, with a fresh line under it. The page's dated items all show on it, so a page keeps one. */
  const hasCalendar = holdsCalendar(list.items)
  const addCalendar = () => insertAtCaret([newBlock('calendar'), newBlock('text')])

  const styleLabel = block ? (LABELS[block.type] ?? STYLES.find((s) => s.type === block.type)?.label ?? 'Text') : 'Text'
  const styleFixed = !ref || (block !== undefined && LABELS[block.type] !== undefined)
  const inline = (name: string, on: boolean, title: string, child: React.ReactNode) => (
    <button className={'tb-btn' + (on ? ' on' : '')} title={title} onMouseDown={keep} onClick={() => exec(name)}>
      {child}
    </button>
  )

  return (
    <div className="doc-toolbar" ref={bar} role="toolbar" aria-label="Formatting">
      <div className="tb-group">
        <button
          className="tb-btn tb-style"
          onMouseDown={keep}
          onClick={() => toggle('style')}
          disabled={styleFixed}
          aria-haspopup="menu"
          aria-expanded={menu === 'style'}
          title="Paragraph style"
        >
          {styleLabel}
          <Icon d="M4 6.5l4 4 4-4" size={12} />
        </button>
        {menu === 'style' && (
          <div className="slash-menu tb-menu" role="group" aria-label="Paragraph style" onMouseDown={keep}>
            {styles.map((s) => (
              <button key={s.type} className={s.type === block?.type ? 'sel' : ''} onClick={() => setStyle(s.type)}>
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <span className="tb-sep" />
      <div className="tb-group">
        {inline('bold', fmt.bold, 'Bold (⌘B)', <b>B</b>)}
        {inline('italic', fmt.italic, 'Italic (⌘I)', <i>I</i>)}
        {inline('underline', fmt.underline, 'Underline (⌘U)', <u>U</u>)}
        {inline('strikeThrough', fmt.strike, 'Strikethrough', <s>S</s>)}
        <button className={'tb-btn' + (fmt.code ? ' on' : '')} title="Code" onMouseDown={keep} onClick={toggleCode}>
          <code>&lt;&gt;</code>
        </button>
        <button className={'tb-btn' + (fmt.link ? ' on' : '')} title="Link (⌘K)" onMouseDown={keep} onClick={openLink}>
          <Icon d="M6.5 9.5a3 3 0 0 0 4.2.2l2-2a3 3 0 0 0-4.2-4.2l-1 1M9.5 6.5a3 3 0 0 0-4.2-.2l-2 2a3 3 0 0 0 4.2 4.2l1-1" />
        </button>
      </div>
      <span className="tb-sep" />
      <div className="tb-group">
        <button className="tb-btn" title="Text colour" onMouseDown={keep} onClick={() => toggle('color')} aria-expanded={menu === 'color'}>
          <span className="tb-a">A</span>
          <Icon d="M4 6.5l4 4 4-4" size={12} />
        </button>
        {menu === 'color' && (
          <div className="slash-menu tb-menu tb-colors" role="group" aria-label="Text colour" onMouseDown={keep}>
            {COLORS.map((c) => (
              <button
                key={c.name}
                title={c.name}
                style={{ color: c.value === 'inherit' ? 'var(--text)' : c.value }}
                onClick={() => {
                  exec('foreColor', c.value)
                  setMenu(null)
                }}
              >
                A
              </button>
            ))}
          </div>
        )}
      </div>
      <span className="tb-sep" />
      <div className="tb-group">
        {ALIGN.map((a) => (
          <button
            key={a.label}
            className={'tb-btn' + (block && (block.align ?? undefined) === a.value ? ' on' : '')}
            title={a.label}
            disabled={!ref}
            onMouseDown={keep}
            onClick={() => setAlign(a.value)}
          >
            <Icon d={a.d} />
          </button>
        ))}
      </div>
      <span className="tb-sep" />
      <div className="tb-group">
        <button className="tb-btn tb-word" title="Insert a photo" onMouseDown={keep} onClick={() => fileInput.current?.click()}>
          <Icon d="M2.5 3.5h11v9h-11zM2.5 10.5l3.2-3 2.6 2.4 2-1.8 3.2 2.4M10.5 6.2h.01" />
          Photo
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void addPhotos(e.target.files)
            e.target.value = ''
          }}
        />
        <button className="tb-btn tb-word" title="Insert a table" onMouseDown={keep} onClick={() => toggle('table')} aria-expanded={menu === 'table'}>
          <Icon d="M2.5 3.5h11v9h-11zM2.5 7h11M2.5 10h11M7 3.5v9" />
          Table
        </button>
        <button className="tb-btn tb-word" title="Insert a divider (or type ---)" onMouseDown={keep} onClick={addRule}>
          <Icon d="M2.5 8h11" />
          Divider
        </button>
        <button
          className="tb-btn tb-word"
          title={hasCalendar ? 'This page has its calendar; dated items show on it' : 'Insert a calendar (or type /calendar)'}
          onMouseDown={keep}
          onClick={addCalendar}
          disabled={hasCalendar}
        >
          <Icon d="M2.5 3.5h11v10h-11zM2.5 7h11M5.5 2v3M10.5 2v3" />
          Calendar
        </button>
        {menu === 'table' && (
          <div className="slash-menu tb-menu tb-grid-menu" onMouseDown={keep}>
            <div className="tb-grid" onMouseLeave={() => setGrid({ r: 3, c: 3 })}>
              {Array.from({ length: 36 }, (_, i) => {
                const r = Math.floor(i / 6) + 1
                const c = (i % 6) + 1
                return (
                  <button
                    key={i}
                    className={'tb-cell' + (r <= grid.r && c <= grid.c ? ' lit' : '')}
                    aria-label={`${c} columns by ${r} rows`}
                    onMouseEnter={() => setGrid({ r, c })}
                    onClick={() => addTable(r, c)}
                  />
                )
              })}
            </div>
            <div className="menu-label">
              {grid.c} × {grid.r}
            </div>
          </div>
        )}
      </div>
      {menu === 'link' && (
        <div className="tb-link">
          <input
            ref={linkInput}
            value={link.url}
            placeholder="Paste or type a link"
            spellCheck={false}
            onChange={(e) => setLink({ ...link, url: e.target.value })}
            onKeyDown={(e) => {
              if (isEnter(e)) {
                e.preventDefault()
                applyLink()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                restoreRange(savedRange.current)
                setMenu(null)
              }
            }}
          />
          <button className="apply" onMouseDown={keep} onClick={applyLink}>
            {link.existing ? 'Update' : 'Link'}
          </button>
          {link.existing && (
            <button onMouseDown={keep} onClick={removeLink}>
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  )
}
