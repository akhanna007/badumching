import { useStore } from '../store'
import { formatWeekRange, formatWeekTitle, pendingReview, weekNumber, weekTotals } from '../week'
import { WEEKDAYS } from '../types'
import { DEFAULT_DAY_HOURS, dayLoad, formatMinutes, totalMinutes } from '../capacity'
import { importWeekMeetings } from '../calendar'
import { Cover } from './Cover'
import { ScreenshotImport } from './ScreenshotImport'
import { WeekGrid } from './WeekGrid'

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
  const totals = weekTotals(week)
  // Hours on the weekdays against the week's capacity, so an overloaded week reads at the top.
  const loads = WEEKDAYS.map((d) => dayLoad(week.days[d.key]))
  const planned = loads.reduce((n, l) => n + totalMinutes(l), 0)
  const assumed = loads.some((l) => l.assumed > 0)
  const weekCapacity = (settings.dayHours ?? DEFAULT_DAY_HOURS) * 60 * WEEKDAYS.length

  return (
    <div className="view">
      {!settings.coverHidden && (
        <Cover
          cover={settings.cover}
          pos={settings.coverPos ?? 50}
          credit={settings.coverCredit}
          searchHint="calm workspace"
          onCover={setCover}
          onPos={setCoverPos}
          onHide={() => setCoverHidden(true)}
        />
      )}
      <header className="view-head">
        <div className="view-heading">
          <span className="eyebrow">
            Week {weekNumber(week.start)} · {formatWeekRange(week.start)}
          </span>
          <h1 className="view-title">Week of {formatWeekTitle(week.start)}</h1>
        </div>
        <div className="view-tools">
          {settings.coverHidden && (
            <button className="ghost-btn subtle" onClick={() => setCoverHidden(false)}>
              Add cover
            </button>
          )}
          {hasArchive && (
            <button
              className={'ghost-btn subtle review-link' + (pending ? ' pending' : '')}
              title={pending ? 'Last week is waiting to be reviewed' : undefined}
              onClick={() => setReviewOpen(true)}
            >
              Review last week
            </button>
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
          <ScreenshotImport />
          {!calendar && status && <span className="cal-status">{status}</span>}
          {calendar && (
            <span className="cal-controls">
              {status === 'needs-auth' ? (
                <button className="primary-btn small" onClick={() => void importWeekMeetings(true)}>
                  Sign in &amp; import meetings
                </button>
              ) : (
                <button
                  className="ghost-btn"
                  disabled={status === 'importing'}
                  onClick={() => void importWeekMeetings(true)}
                >
                  {status === 'importing' ? 'Importing…' : 'Import meetings'}
                </button>
              )}
              {status && status !== 'needs-auth' && status !== 'importing' && (
                <span className="cal-status">{status}</span>
              )}
            </span>
          )}
        </div>
      </header>
      <WeekGrid week={week} live />
    </div>
  )
}
