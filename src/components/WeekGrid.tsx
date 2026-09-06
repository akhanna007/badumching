import type { Week } from '../types'
import { WEEKDAYS } from '../types'
import { dayDate, toISODate } from '../week'
import { useStore } from '../store'
import { DEFAULT_DAY_HOURS } from '../capacity'
import { TodoSection } from './TodoSection'

const month = (d: Date) => d.toLocaleDateString(undefined, { month: 'short' })

/** The Mon–Fri / Weekend / Notes grid. `live` wires up editing; false renders an archived week. */
export function WeekGrid({ week, live }: { week: Week; live: boolean }) {
  const todayISO = toISODate(new Date())
  const sat = dayDate(week.start, 5)
  const sun = dayDate(week.start, 6)
  const weekendMonth = sat.getMonth() === sun.getMonth() ? month(sat) : `${month(sat)}–${month(sun)}`
  const weekendIsToday = live && (toISODate(sat) === todayISO || toISODate(sun) === todayISO)
  const dayHours = useStore((s) => s.data.settings.dayHours) ?? DEFAULT_DAY_HOURS

  return (
    <div className="week-grid">
      {WEEKDAYS.map(({ key, label, offset }) => {
        const date = dayDate(week.start, offset)
        const isToday = live && toISODate(date) === todayISO
        return (
          <TodoSection
            key={key}
            className={'weekday' + (isToday ? ' today' : '')}
            title={label}
            date={{ month: month(date), day: String(date.getDate()) }}
            blocks={week.days[key]}
            loc={live ? { kind: 'day', day: key } : undefined}
            capacity={dayHours * 60}
          />
        )
      })}
      <TodoSection
        className={'weekend' + (weekendIsToday ? ' today' : '')}
        title="Weekend"
        date={{ month: weekendMonth, day: `${sat.getDate()}–${sun.getDate()}` }}
        blocks={week.days.weekend}
        loc={live ? { kind: 'day', day: 'weekend' } : undefined}
        capacity={null}
      />
      <TodoSection
        className="notes"
        title="Notes"
        meta="icebox · meta · triage"
        hint={live ? 'Unfinished items from last week land here each Monday.' : undefined}
        blocks={week.days.notes}
        loc={live ? { kind: 'day', day: 'notes' } : undefined}
      />
    </div>
  )
}
