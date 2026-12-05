import { useEffect } from 'react'
import { useStore } from './store'
import { Sidebar } from './components/Sidebar'
import { WeekView } from './components/WeekView'
import { ListView } from './components/ListView'
import { ArchiveView } from './components/ArchiveView'
import { WeekCelebration } from './components/WeekCelebration'
import { ReviewView } from './components/ReviewView'
import { CommandPalette } from './components/CommandPalette'
import { FormatToolbar } from './components/FormatToolbar'
import { SelectionBar } from './components/SelectionBar'
import { Marquee } from './components/Marquee'
import { WebMcpTools } from './components/WebMcpTools'
import { Toast } from './components/Toast'
import { HandoffSheet } from './components/Handoff'
import { signInLinkError } from './supabase'
import { GuideView } from './components/GuideView'
import { Assistant } from './components/Assistant'
import { importWeekMeetings } from './calendar'
import { hasHeavyImages, slimEmbedded } from './covers'
import { pendingReview, weekTotals } from './week'
import { litDiamonds, openToday, tabTitle, weekPlace } from './personal'
import { isReviewSnoozed } from './review'
import { ACCENTS, isHexColor } from './components/Sidebar'

/** The orange of the app icon; the tab icon uses it too. The in-app mark keeps following the accent. */
const BRAND = '#f97316'

/** The app icon as an SVG data URL for the tab: the orange mark on its dark tile, whatever the theme. */
/** The mark, with `lit` of its three diamonds in full colour and the rest dimmed: the week's progress. */
function favicon(lit = 3): string {
  const dia = (cx: number, cy: number, s: number, n: number, extra = '') =>
    `<rect x="${cx - s / 2}" y="${cy - s / 2}" width="${s}" height="${s}" rx="${s * 0.12}" transform="rotate(45 ${cx} ${cy})"${n > lit ? ' opacity="0.3"' : ''}${extra}/>`
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">` +
    `<mask id="c"><rect width="40" height="40" fill="#fff"/><path d="M27.5 8.5Q28.6 12.9 33 14Q28.6 15.1 27.5 19.5Q26.4 15.1 22 14Q26.4 12.9 27.5 8.5Z" fill="#000"/></mask>` +
    `<rect width="40" height="40" rx="9" fill="#141311"/>` +
    `<g transform="translate(4.4 4.4) scale(0.78)" fill="${BRAND}">${dia(6, 34, 5.5, 1)}${dia(15.5, 28, 8, 2)}${dia(27.5, 14, 15, 3, ' mask="url(#c)"')}</g></svg>`
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

/** A focused element whose own undo stack should handle ⌘Z: text fields and editable blocks. */
function isTypingTarget(el: Element | null): boolean {
  if (!el) return false
  const h = el as HTMLElement
  if (h.isContentEditable || h.tagName === 'TEXTAREA') return true
  if (h.tagName !== 'INPUT') return false
  return !/^(checkbox|radio|button|submit|range|color)$/.test((h as HTMLInputElement).type)
}

export default function App() {
  const view = useStore((s) => s.view)
  const assistantOpen = useStore((s) => s.assistantOpen)
  const settings = useStore((s) => s.data.settings)
  const clearSelection = useStore((s) => s.clearSelection)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const lastChangeWasTyping = useStore((s) => s.lastChangeWasTyping)
  const pendingId = useStore((s) => pendingReview(s.data)?.id ?? null)

  // The sign-in link that opened this page was no good (used already, or expired): say so rather than land silently.
  useEffect(() => {
    if (!signInLinkError) return
    const { notify, requestPanel } = useStore.getState()
    notify('That sign-in link has expired or was already used. Send a new one.', { label: 'Sign in', run: () => requestPanel('sync') })
  }, [])

  // Multi-block selection clears on Escape or any click away from the handles/menus.
  // ⌘Z / ⇧⌘Z step the document back and forward; while typing, the field's own undo takes precedence.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearSelection()
      // ⌘J opens (or closes) voice and chat.
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        useStore.getState().setAssistantOpen(!useStore.getState().assistantOpen)
        return
      }
      // ⌘K opens search, unless text is selected in an editor: then the format toolbar (or a page's
      // toolbar) makes a link, and the palette must not swallow the URL as a search.
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        if (document.querySelector('.fmt-bar')) return
        const sel = window.getSelection()
        if (sel && !sel.isCollapsed && isTypingTarget(document.activeElement)) return
        e.preventDefault()
        useStore.getState().setPalette(!useStore.getState().palette)
        return
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z') {
        if (useStore.getState().palette) return
        if (isTypingTarget(document.activeElement) && lastChangeWasTyping()) return
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
    }
    const onDown = (e: MouseEvent) => {
      if (e.shiftKey || e.metaKey || e.ctrlKey) return
      // A press on an already-selected row is the start of dragging the group; keep the selection.
      if (!(e.target as HTMLElement).closest('.grip, .slash-menu, .select-bar, .block-row.selected')) clearSelection()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [clearSelection, undo, redo, lastChangeWasTyping])

  // A tab left open into a new week rolls over on its own: checked every minute and whenever
  // the tab comes back into view, so the review is up by the time anyone looks. A rollover also
  // fetches the new week's meetings.
  useEffect(() => {
    const check = () => {
      if (!useStore.getState().rolloverNow()) return
      if (useStore.getState().data.settings.calendar) void importWeekMeetings(false)
    }
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
  }, [])

  // A week was archived and not yet reviewed, however that happened (load, sync, or the timer):
  // the review floats up, unless "Later" was pressed today.
  useEffect(() => {
    if (pendingId && !isReviewSnoozed(pendingId)) useStore.getState().setReviewOpen(true)
  }, [pendingId])

  // Pictures heavier than the screen needs (pasted in whole, or from before there was a budget)
  // are re-encoded a moment after they land, outside the undo history.
  useEffect(() => {
    let timer = 0
    let busy = false
    const slim = async () => {
      if (busy) return
      const { data } = useStore.getState()
      if (!hasHeavyImages(data)) return
      busy = true
      try {
        const next = await slimEmbedded(data)
        if (next && useStore.getState().data === data) useStore.getState().houseKeep(next)
      } finally {
        busy = false
      }
    }
    const schedule = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void slim(), 1500)
    }
    schedule()
    const unsubscribe = useStore.subscribe((s, prev) => {
      if (s.data !== prev.data) schedule()
    })
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
    }
  }, [])

  // New week (or first run after connecting): try a silent meeting import.
  // If it needs a sign-in click, WeekView shows the button instead.
  useEffect(() => {
    const { data } = useStore.getState()
    const cfg = data.settings.calendar
    if (cfg && cfg.lastImport !== data.week.start) void importWeekMeetings(false)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    // `accent` is a preset id, or a custom #rrggbb picked from the color input.
    const preset = ACCENTS.find((a) => a.id === settings.accent)
    const color = preset?.color ?? (isHexColor(settings.accent) ? settings.accent : '#5b5bd6')
    root.dataset.accent = preset ? preset.id : 'custom'
    if (preset) root.style.removeProperty('--accent')
    else root.style.setProperty('--accent', color)
    if (settings.theme === 'system') delete root.dataset.theme
    else root.dataset.theme = settings.theme
    root.dataset.look = settings.look ?? 'clean'
    root.dataset.meetingTimes = settings.hideMeetingTimes ? 'hidden' : 'shown'
    // Installed as an app, the window chrome takes the page's own paper color, whichever theme is on.
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
    if (bg) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg))
  }, [settings])

  // The tab: what's left today and where you are, and an icon that fills in as the week gets done.
  const week = useStore((s) => s.data.week)
  const lists = useStore((s) => s.data.lists)
  useEffect(() => {
    const now = new Date()
    const place =
      view.name === 'list'
        ? (lists.find((l) => l.id === view.listId)?.name ?? 'Page')
        : view.name === 'archive'
          ? 'Weekly Archive'
          : view.name === 'guide'
            ? 'How this works'
            : weekPlace(week)
    document.title = tabTitle(place, openToday(week, now))
    const { done, open } = weekTotals(week)
    document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', favicon(litDiamonds(done, open)))
  }, [view, week, lists])

  return (
    <div className={'app' + (assistantOpen ? ' assistant-open' : '')}>
      <Sidebar />
      <main className="content">
        {view.name === 'week' && <WeekView />}
        {view.name === 'list' && <ListView key={view.listId} listId={view.listId} />}
        {view.name === 'archive' && <ArchiveView key={view.weekId} weekId={view.weekId} />}
        {view.name === 'guide' && <GuideView />}
      </main>
      <FormatToolbar />
      <SelectionBar />
      <Marquee />
      <ReviewView />
      <Toast />
      <HandoffSheet />
      <WeekCelebration />
      <CommandPalette />
      <WebMcpTools />
      <Assistant />
    </div>
  )
}
