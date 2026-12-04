import type { Block } from './types'

/**
 * How many to-dos a day holds, and how many of them are ticked off.
 * Counts only blocks whose type is 'todo', including those nested inside a toggle (block.children).
 */
export function countTodos(blocks: Block[]): { done: number; total: number } {
  let done = 0
  let total = 0
  for (const block of blocks) {
    if (block.type === 'todo') {
      total++
      if (block.done) done++
    }
    if (block.children) {
      const inner = countTodos(block.children)
      done += inner.done
      total += inner.total
    }
  }
  return { done, total }
}
