import { useRef, useState } from 'react'
import { useStore } from '../store'
import { canStartNextWeek, formatWeekRange, formatWeekTitle, pendingReview, weekNumber, weekTotals } from '../week'
import { WEEKDAYS, type CalendarProvider } from '../types'
import { DEFAULT_DAY_HOURS, dayLoad, formatMinutes, totalMinutes } from '../capacity'
import { importWeekMeetings } from '../calendar'
import { Cover, type CoverHandle } from './Cover'
import { useDismiss } from './dismiss'
import { Intention } from './Intention'
import { ScreenshotImport, type ScreenshotHandle } from './ScreenshotImport'
import { WeekGrid } from './WeekGrid'
import { GOALS_COVER } from '../goalsBanner'
import { greeting } from '../personal'

const PROVIDER: Record<CalendarProvider, string> = { google: 'Google', outlook: 'Outlook' }

export function WeekView() {
  const week = useStore((s) => s.data.week)
  const calendar = useStore((s) => s.data.settings.calendar)
  const settings = useStore((s) => s.data.settings)
  const setCover = useStore((s) => s.setCover)
  const setCoverPos = useStore((s) => s.setCoverPos)
  const setCoverHidden = useStore((s) => s.setCoverHidden)
  const status = useStore((s) => s.calendarStatus)
  const hasArchive = useStore((s) => s.data.archive.length > 0)
  const pending = useStore((s) => pendingReview(s.data))
  const setReviewOpen = useStore((s) => s.setReviewOpen)
  const early = useStore((s) => canStartNextWeek(s.data))
  const startNextWeek = useStore((s) => s.startNextWeek)
  const notify = useStore((s) => s.notify)
  const totals = weekTotals(week)
  // Hours on the weekdays against the week's capacity, so an overloaded week reads at the top.
  const loads = WEEKDAYS.map((d) => dayLoad(week.days[d.key]))
  const planned = loads.reduce((n, l) => n + totalMinutes(l), 0)
  const assumed = loads.some((l) => l.assumed > 0)
  const weekCapacity = (settings.dayHours ?? DEFAULT_DAY_HOURS) * 60 * WEEKDAYS.length

  // Everything the header used to spell out as buttons lives behind one ⋯.
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const coverRef = useRef<CoverHandle>(null)
  const shotRef = useRef<ScreenshotHandle>(null)
  useDismiss(menuRef, menuOpen, () => setMenuOpen(false))
  const pick = (fn: () => void) => () => {
    setMenuOpen(false)
    fn()
  }
  const importing = status === 'importing'
  const reading = status === 'reading screenshot…'
  // While a screenshot is being read or meetings are coming in, the header says so; afterwards what the
  // import came back with stays readable next to the count, as before.
  const live = reading ? 'Reading screenshot…' : importing ? 'Importing meetings…' : null
  const message = live ?? (status && status !== 'needs-auth' ? status : null)

  /**
   * Weekend head start: close the week now and the review floats up with what is left to
   * triage. Undo steps back over the meeting import too, so it lands on the week as it was.
   */
  const startEarly = () => {
    const mark = useStore.getState().historyLength()
    if (!startNextWeek()) return
    const { data } = useStore.getState()
    if (data.settings.calendar) void importWeekMeetings(false)
    notify(`Started the week of ${formatWeekTitle(data.week.start)}`, {
      label: 'Undo',
      run: () => {
        const { undo, historyLength } = useStore.getState()
        while (historyLength() > mark && undo()) {
          /* back to before the head start */
        }
        setReviewOpen(false)
      },
    })
  }

  return (
    <div className="view">
      {!settings.coverHidden && (
        <Cover
          ref={coverRef}
          cover={settings.cover}
          pos={settings.coverPos ?? 50}
          credit={settings.coverCredit}
          searchHint="calm workspace"
          onCover={setCover}
          onPos={setCoverPos}
          onHide={() => setCoverHidden(true)}
          goalsOption
        />
      )}
      <header className={'view-head week-head' + (early ? ' early stacked' : message ? ' stacked' : '')}>
        <div className="view-heading">
          {settings.name && <p className="week-greeting">{greeting(settings.name, new Date().getHours())}</p>}
          <span className="eyebrow">
            Week {weekNumber(week.start)} · {formatWeekRange(week.start)}
          </span>
          <h1 className="view-title">Week of {formatWeekTitle(week.start)}</h1>
          <Intention text={week.intention} />
        </div>
        <div className="view-tools">
          <span className="view-range">
            Week {weekNumber(week.start)} · {formatWeekRange(week.start)}
          </span>
          {message && (
            <span className={'cal-status' + (live ? ' busy' : '')} role="status">
              {message}
            </span>
          )}
          <span className="view-meta">
            {totals.open} open · {totals.done} done
            {planned > 0 && (
              <>
                {' · '}
                <span
                  className={planned > weekCapacity ? 'over' : undefined}
                  title={`Meetings and estimated to-dos, Monday to Friday, against ${formatMinutes(weekCapacity)}`}
                >
                  {assumed ? '~' : ''}
                  {formatMinutes(planned)} of {formatMinutes(weekCapacity)}
                </span>
              </>
            )}
          </span>
          {early && (
            <button
              className="ghost-btn start-next"
              title="It’s the weekend: archive this week now, review it, and triage what’s left into next week"
              onClick={startEarly}
            >
              Start next week
            </button>
          )}
          <div className="more-wrap" ref={menuRef}>
            <button
              className={'more-btn' + (menuOpen ? ' open' : '') + (pending ? ' pending' : '') + (early ? ' early' : '')}
              aria-label="Week options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              title={pending ? 'Last week is waiting to be reviewed' : undefined}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
                <circle cx="3" cy="8" r="1.4" />
                <circle cx="8" cy="8" r="1.4" />
                <circle cx="13" cy="8" r="1.4" />
              </svg>
            </button>
            {menuOpen && (
              <div className="head-menu" role="menu">
                {early && (
                  <>
                    <button role="menuitem" className="menu-start" onClick={pick(startEarly)}>
                      <span className="menu-dot" aria-hidden="true" />
                      Start next week
                      <span className="menu-hint">Weekend</span>
                    </button>
                    <div className="menu-sep menu-start" role="separator" />
                  </>
                )}
                {hasArchive && (
                  <>
                    <button role="menuitem" onClick={pick(() => setReviewOpen(true))}>
                      {pending && <span className="menu-dot" aria-hidden="true" />}
                      Review last week
                      {pending && <span className="menu-hint">Waiting</span>}
                    </button>
                    <div className="menu-sep" role="separator" />
                  </>
                )}
                <div className="menu-label">Calendar</div>
                {calendar && (
                  <button
                    role="menuitem"
                    disabled={importing}
                    onClick={pick(() => {
                      void importWeekMeetings(true)
                    })}
                  >
                    {status === 'needs-auth' ? 'Sign in & import meetings' : importing ? 'Importing…' : 'Import meetings'}
                    <span className="menu-hint">{PROVIDER[calendar.provider] ?? calendar.provider}</span>
                  </button>
                )}
                <button role="menuitem" disabled={reading} onClick={() => pick(() => shotRef.current?.start())()}>
                  {reading ? 'Reading…' : 'Import a screenshot'}
                </button>
                <div className="menu-sep" role="separator" />
                <div className="menu-label">Cover</div>
                {settings.coverHidden ? (
                  <button role="menuitem" onClick={pick(() => setCoverHidden(false))}>
                    Add cover
                  </button>
                ) : (
                  <>
                    <button role="menuitem" onClick={() => pick(() => coverRef.current?.upload())()}>
                      {settings.cover ? 'Change cover' : 'Upload a cover'}
                    </button>
                    <button role="menuitem" onClick={() => pick(() => coverRef.current?.unsplash())()}>
                      Pick from Unsplash
                    </button>
                    {settings.cover !== GOALS_COVER && (
                      <button role="menuitem" onClick={pick(() => setCover(GOALS_COVER))}>
                        Goals banner
                      </button>
                    )}
                    {settings.cover && settings.cover !== GOALS_COVER && (
                      <button role="menuitem" onClick={() => pick(() => coverRef.current?.reposition())()}>
                        Reposition
                      </button>
                    )}
                    <button role="menuitem" onClick={pick(() => setCoverHidden(true))}>
                      Hide cover
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          <ScreenshotImport ref={shotRef} />
        </div>
      </header>
      <WeekGrid week={week} live />
    </div>
  )
}
