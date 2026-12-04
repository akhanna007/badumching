import { describe, expect, it } from 'vitest'
import type { Block } from './types'
import { countTodos } from './dayProgress'

const todo = (done: boolean): Block => ({ id: crypto.randomUUID(), type: 'todo', text: 'x', done })
const text = (): Block => ({ id: crypto.randomUUID(), type: 'text', text: 'note' })

describe('countTodos', () => {
  it('is zero for an empty day', () => {
    expect(countTodos([])).toEqual({ done: 0, total: 0 })
  })

  it('counts to-dos and the ones ticked off', () => {
    expect(countTodos([todo(true), todo(false), todo(true)])).toEqual({ done: 2, total: 3 })
  })

  it('ignores lines that are not to-dos', () => {
    expect(countTodos([text(), todo(true), text()])).toEqual({ done: 1, total: 1 })
  })

  it('counts to-dos nested inside a toggle', () => {
    const toggle: Block = { id: 't', type: 'toggle', text: 'Errands', children: [todo(true), todo(false)] }
    expect(countTodos([toggle, todo(false)])).toEqual({ done: 1, total: 3 })
  })
})
