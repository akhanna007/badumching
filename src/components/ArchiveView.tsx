import { useStore } from '../store'
import { formatWeekRange, formatWeekTitle, weekNumber } from '../week'
import { Intention } from './Intention'
import { WeekGrid } from './WeekGrid'

export function ArchiveView({ weekId }: { weekId: string }) {
  const week = useStore((s) => s.data.archive.find((w) => w.id === weekId))
  if (!week) return null

  return (
    <div className="view">
      <header className="view-head week-head">
        <div className="view-heading">
          <span className="eyebrow">
            Week {weekNumber(week.start)} · {formatWeekRange(week.start)}
          </span>
          <h1 className="view-title">Week of {formatWeekTitle(week.start)}</h1>
          <Intention text={week.intention} readOnly />
        </div>
        <div className="view-tools">
          <span className="chip">Archived</span>
        </div>
      </header>
      <WeekGrid week={week} live={false} />
    </div>
  )
}
