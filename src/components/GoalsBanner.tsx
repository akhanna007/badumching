import { useMemo, type CSSProperties } from 'react'
import { useStore } from '../store'
import { goals as goalsOf, goalStats } from '../goals'
import { BURST_PATH, MAX_PANELS, bannerModel, type BannerGoal } from '../goalsBanner'
import './GoalsBanner.css'

const hue = (color: string) => ({ '--gb': color }) as CSSProperties

function Burst() {
  return (
    <svg viewBox="-1 -1 2 2" width="14" height="14" aria-hidden="true">
      <path d={BURST_PATH} fill="currentColor" />
    </svg>
  )
}

/** The goals banner: one flat panel per goal this week, and a pill that strings them together. */
export function GoalsBanner() {
  const data = useStore((s) => s.data)
  const model = useMemo(() => {
    const goals: BannerGoal[] = goalsOf(data).map((g) => {
      const { done, open } = goalStats(data.week, [], g.id)
      return { name: g.name, color: g.hue, done, total: done + open }
    })
    return bannerModel(goals)
  }, [data])

  return (
    <div className={'goals-banner' + (model.starter ? ' starter' : '')} role="img" aria-label={model.label}>
      <div className="gb-panels" aria-hidden="true">
        {model.panels.slice(0, MAX_PANELS).map((p, i) => (
          <div key={p.name + i} className={'gb-panel' + (p.finished ? ' finished' : '')} style={hue(p.color)}>
            <div className="gb-dots">
              {p.dots.map((filled, k) => (
                <span key={k} className={filled ? 'gb-dot on' : 'gb-dot'} style={{ animationDelay: `${i * 90 + k * 28}ms` }} />
              ))}
            </div>
            <div className="gb-title">
              <span className="gb-badge">{p.finished ? <Burst /> : i + 1}</span>
              <span className="gb-name">{p.name}</span>
            </div>
            <div className="gb-status">{p.status}</div>
          </div>
        ))}
      </div>
      <div className="gb-pill" aria-hidden="true">
        {model.chain.map((c, i) => (
          <span key={c.text + i} className="gb-chain">
            {i > 0 && (
              <svg className="gb-arrow" viewBox="0 0 16 10" width="16" height="10" aria-hidden="true">
                <path d="M1 5h13M10 1.5 14 5l-4 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            <span className="gb-word" style={hue(c.color)}>
              {c.text}
            </span>
          </span>
        ))}
        <span className="gb-note">{model.note}</span>
      </div>
    </div>
  )
}
