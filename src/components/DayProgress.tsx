import type { Block } from '../types'
import { countTodos } from '../dayProgress'
import './DayProgress.css'

/** A thin bar under a day's header: the share of its to-dos that are done. Nothing when the day has none. */
export function DayProgress({ blocks }: { blocks: Block[] }) {
  const { done, total } = countTodos(blocks)
  if (total === 0) return null
  const percent = Math.round((done / total) * 100)
  return (
    <div
      className="day-progress"
      role="progressbar"
      aria-label={`${done} of ${total} to-dos done`}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      title={`${done} of ${total} done`}
    >
      <div className="day-progress-fill" style={{ width: `${percent}%` }} />
    </div>
  )
}
