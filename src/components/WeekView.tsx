import { useStore } from '../store'
import { formatWeekRange, formatWeekTitle, weekNumber, weekTotals } from '../week'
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
  const totals = weekTotals(week)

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
          <span className="view-meta">
            {totals.open} open · {totals.done} done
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
