import { useEffect, useRef, useState } from 'react'
import { CELEBRATION_EVENT, THEMES, playCelebration, type celebrationFor } from '../celebration'
import { formatWeekRange } from '../week'
import './WeekCelebration.css'

type Celebration = NonNullable<ReturnType<typeof celebrationFor>>
function preference(key: string) {
  try { return localStorage.getItem(`badumching:celebration:${key}`) !== 'off' } catch { return true }
}
function savePreference(key: string, value: boolean) {
  try { localStorage.setItem(`badumching:celebration:${key}`, value ? 'on' : 'off') } catch { /* Session preference still works. */ }
}

export function WeekCelebration() {
  const [moment, setMoment] = useState<Celebration | null>(null)
  const [replay, setReplay] = useState(0)
  const [sound, setSound] = useState(() => preference('sound'))
  const [haptics, setHaptics] = useState(() => preference('haptics'))
  const canvas = useRef<HTMLCanvasElement>(null)
  const stopFeedback = useRef<() => void>(() => {})
  const reduced = useRef(false)
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    reduced.current = media.matches
    const change = () => { reduced.current = media.matches; setReplay((n) => n + 1) }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    const celebrate = (event: Event) => {
      const detail = (event as CustomEvent<Celebration>).detail
      stopFeedback.current()
      stopFeedback.current = playCelebration(detail.theme, sound, haptics && !reduced.current)
      setMoment(detail)
      setReplay((n) => n + 1)
    }
    window.addEventListener(CELEBRATION_EVENT, celebrate)
    return () => window.removeEventListener(CELEBRATION_EVENT, celebrate)
  }, [sound, haptics])
  useEffect(() => {
    if (!moment) return
    let disposed = false
    let destroy: (() => void) | undefined
    if (!reduced.current) {
      void import('../celebrationScene').then(({ createCelebration }) => {
        if (!disposed && canvas.current) {
          try { destroy = createCelebration(canvas.current, moment.theme, moment.seed) } catch { /* Keep the card on devices without WebGL. */ }
        }
      }).catch(() => {})
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMoment(null) }
    const onVisibility = () => { if (document.hidden) setMoment(null) }
    window.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      disposed = true
      destroy?.()
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [moment, replay])
  useEffect(() => {
    if (moment) return () => stopFeedback.current()
  }, [moment])
  if (!moment) return null
  const theme = THEMES[moment.theme]
  return (
    <div className="week-celebration" style={{ '--celebration-color': theme.colors[0] } as React.CSSProperties}>
      <canvas ref={canvas} aria-hidden="true" />
      <section className="celebration-card" aria-label="Week completed">
        <button className="celebration-close" aria-label="Dismiss celebration" onClick={() => setMoment(null)}>×</button>
        <div className="celebration-star" aria-hidden="true">✧</div>
        <div role="status" aria-live="polite">
          <p className="celebration-kicker">Look at what you made happen</p>
          <h2><span>{moment.done}</span> things done.</h2>
          <p className="celebration-message">A week of little steps. A lot to be proud of.</p>
          <p className="celebration-date">{formatWeekRange(moment.start)} · {theme.name}</p>
        </div>
        <div className="celebration-actions">
          <button onClick={() => {
            stopFeedback.current()
            stopFeedback.current = playCelebration(moment.theme, sound, haptics && !reduced.current)
            setReplay((n) => n + 1)
          }}>Another little hooray ↗</button>
          <button aria-pressed={sound} onClick={() => { stopFeedback.current(); setSound(!sound); savePreference('sound', !sound) }}>Sound {sound ? 'on' : 'off'}</button>
          {'vibrate' in navigator && <button aria-pressed={haptics} onClick={() => { stopFeedback.current(); setHaptics(!haptics); savePreference('haptics', !haptics) }}>Haptics {haptics ? 'on' : 'off'}</button>}
        </div>
      </section>
    </div>
  )
}
