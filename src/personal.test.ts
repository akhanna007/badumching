import { describe, expect, it } from 'vitest'
import { cleanName, greeting, litDiamonds, openToday, tabTitle, todayKey } from './personal'
import type { Block, Week } from './types'

const todo = (done: boolean): Block => ({ id: Math.random().toString(36), type: 'todo', text: 'x', done }) as Block
const week = (days: Partial<Week['days']> = {}): Week =>
  ({
    start: '2026-11-30',
    days: { mon: [], tue: [], wed: [], thu: [], fri: [], weekend: [], notes: [], ...days },
  }) as Week

describe('cleanName', () => {
  it('trims, keeps one line and caps the length', () => {
    expect(cleanName('  Ajay \n Khanna ')).toBe('Ajay Khanna')
    expect(cleanName('x'.repeat(60))).toHaveLength(40)
    expect(cleanName('   ')).toBeUndefined()
  })
})

describe('greeting', () => {
  it('follows the time of day', () => {
    expect(greeting('Ajay', 8)).toBe('Good morning, Ajay')
    expect(greeting('Ajay', 13)).toBe('Good afternoon, Ajay')
    expect(greeting('Ajay', 20)).toBe('Good evening, Ajay')
    expect(greeting('Ajay', 2)).toBe('Good evening, Ajay')
  })
})

describe('today', () => {
  it('finds today’s card, the weekend, or nothing', () => {
    expect(todayKey(week(), new Date(2026, 11, 2))).toBe('wed')
    expect(todayKey(week(), new Date(2026, 11, 6))).toBe('weekend')
    expect(todayKey(week(), new Date(2026, 11, 8))).toBeNull()
  })

  it('counts only today’s open to-dos', () => {
    const w = week({ wed: [todo(false), todo(true), todo(false)], thu: [todo(false)] })
    expect(openToday(w, new Date(2026, 11, 2))).toBe(2)
  })
})

describe('tabTitle', () => {
  it('leads with what is left today', () => {
    expect(tabTitle('Week 49', 4)).toBe('(4) Week 49 · WeekPilot')
    expect(tabTitle('Week 49', 0)).toBe('Week 49 · WeekPilot')
  })
})

describe('litDiamonds', () => {
  it('lights a diamond per third done, all three when finished', () => {
    expect(litDiamonds(0, 6)).toBe(0)
    expect(litDiamonds(2, 4)).toBe(1)
    expect(litDiamonds(4, 2)).toBe(2)
    expect(litDiamonds(6, 0)).toBe(3)
    expect(litDiamonds(0, 0)).toBe(3)
  })
})
