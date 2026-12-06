import { describe, expect, it } from 'vitest'
import { addDays, checkinId, recentDays, streak, tomorrowLines, tomorrowTarget } from './checkin'
import type { Checkin } from './types'

const ci = (date: string, text = 'something'): Checkin => ({ id: checkinId(date), date, answers: { q1: text } })

describe('addDays', () => {
  it('crosses month ends', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30')
  })
})

describe('streak', () => {
  it('counts days in a row ending today', () => {
    expect(streak([ci('2026-12-06'), ci('2026-12-05'), ci('2026-12-04'), ci('2026-12-01')], '2026-12-06')).toBe(3)
  })
  it('still counts from yesterday while today is not done yet', () => {
    expect(streak([ci('2026-12-05'), ci('2026-12-04')], '2026-12-06')).toBe(2)
  })
  it('ignores check-ins with only blank answers', () => {
    expect(streak([ci('2026-12-06', '   '), ci('2026-12-05')], '2026-12-06')).toBe(1)
    expect(streak([], '2026-12-06')).toBe(0)
  })
})

describe('recentDays', () => {
  it('lists the last days oldest first, marking check-ins', () => {
    const days = recentDays([ci('2026-12-06'), ci('2026-12-04')], '2026-12-06', 3)
    expect(days).toEqual([
      { date: '2026-12-04', done: true },
      { date: '2026-12-05', done: false },
      { date: '2026-12-06', done: true },
    ])
  })
})

describe('tomorrowLines', () => {
  it('makes one to-do per line and drops list markers', () => {
    expect(tomorrowLines('- Call Sam\n\n2. Gym\n• Book flights\n[ ] Pay rent\nPlain line')).toEqual([
      'Call Sam',
      'Gym',
      'Book flights',
      'Pay rent',
      'Plain line',
    ])
  })
})

describe('tomorrowTarget', () => {
  const week = '2026-11-30' // Monday
  it('picks tomorrow’s weekday card', () => {
    expect(tomorrowTarget(week, '2026-12-02')).toEqual({ day: 'thu', label: 'Thursday' })
  })
  it('uses the Weekend card from Friday and Saturday', () => {
    expect(tomorrowTarget(week, '2026-12-04').day).toBe('weekend')
    expect(tomorrowTarget(week, '2026-12-05').day).toBe('weekend')
  })
  it('falls back to Notes when tomorrow is next week', () => {
    expect(tomorrowTarget(week, '2026-12-06')).toEqual({ day: 'notes', label: 'Notes' })
  })
})
