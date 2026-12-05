import { describe, expect, it } from 'vitest'
import { bannerModel, dotsFor, statusFor, type BannerGoal } from './goalsBanner'

const goal = (name: string, done: number, total: number, color = '#5b5bd6'): BannerGoal => ({ name, color, done, total })

describe('dotsFor', () => {
  it('gives one dot per to-do, filled when done', () => {
    expect(dotsFor(2, 5)).toEqual([true, true, false, false, false])
  })

  it('caps at 20 dots, in proportion', () => {
    const dots = dotsFor(30, 40)
    expect(dots).toHaveLength(20)
    expect(dots.filter(Boolean)).toHaveLength(15)
  })

  it('has no dots for a goal with nothing this week', () => {
    expect(dotsFor(0, 0)).toEqual([])
  })
})

describe('statusFor', () => {
  it('reads like a person would say it', () => {
    expect(statusFor(0, 4)).toBe('4 to go')
    expect(statusFor(3, 5)).toBe('3 of 5 done')
    expect(statusFor(4, 4)).toBe('All 4 done')
    expect(statusFor(1, 1)).toBe('Done')
  })
})

describe('bannerModel', () => {
  it('makes a panel per goal with items this week, biggest first', () => {
    const m = bannerModel([goal('Health', 4, 4, '#30a46c'), goal('Idle', 0, 0), goal('Launch', 3, 5, '#e93d82')])
    expect(m.starter).toBe(false)
    expect(m.panels.map((p) => [p.name, p.status, p.finished])).toEqual([
      ['Launch', '3 of 5 done', false],
      ['Health', 'All 4 done', true],
    ])
    expect(m.chain).toEqual([
      { text: 'Launch', color: '#e93d82' },
      { text: 'Health', color: '#30a46c' },
    ])
    expect(m.note).toBe('7 of 9 done this week')
    expect(m.label).toBe('Goals this week: Launch, 3 of 5 done; Health, All 4 done.')
  })

  it('counts goals beyond the four panels in the note', () => {
    const m = bannerModel(Array.from({ length: 6 }, (_, i) => goal(`G${i}`, 1, 2)))
    expect(m.chain).toHaveLength(4)
    expect(m.note).toBe('6 of 12 done this week · 2 more goals')
  })

  it('shows Plan, Do, Celebrate and how to begin when there are no goals', () => {
    const m = bannerModel([goal('Idle', 0, 0)])
    expect(m.starter).toBe(true)
    expect(m.panels.map((p) => p.name)).toEqual(['Plan', 'Do', 'Celebrate'])
    expect(m.note).toContain('#')
  })
})
