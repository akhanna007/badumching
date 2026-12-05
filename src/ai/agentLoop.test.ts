import { describe, expect, it } from 'vitest'
import { runAgent } from './agentLoop'
import type { ChatMessage, ModelReply, Provider, ToolCall } from './types'

/** A pretend model that gives the scripted replies in order and remembers what it was sent. */
function fakeProvider(replies: ModelReply[]) {
  const seen: ChatMessage[][] = []
  const provider: Provider = {
    async chat(messages) {
      seen.push(structuredClone(messages))
      const next = replies.shift()
      if (!next) throw new Error('The fake model ran out of replies')
      return next
    },
  }
  return { provider, seen }
}

const call = (id: string, name: string, args: object): ToolCall => ({
  id,
  type: 'function',
  function: { name, arguments: JSON.stringify(args) },
})

const start: ChatMessage[] = [
  { role: 'system', content: 'You plan weeks.' },
  { role: 'user', content: 'Add call dentist to Thursday' },
]

describe('runAgent', () => {
  it('returns the answer straight away when the model calls no tools', async () => {
    const { provider } = fakeProvider([{ content: 'Hello!', toolCalls: [] }])
    const runTool = async () => ({ content: 'should not run', error: false })
    const result = await runAgent({ provider, tools: [], runTool, messages: start })
    expect(result.text).toBe('Hello!')
    expect(result.messages.at(-1)).toEqual({ role: 'assistant', content: 'Hello!' })
  })

  it('runs a requested tool, sends the result back, and returns the final answer', async () => {
    const { provider, seen } = fakeProvider([
      { content: null, toolCalls: [call('c1', 'add_items', { text: 'call dentist', where: 'Thursday' })] },
      { content: 'Added it to Thursday.', toolCalls: [] },
    ])
    const ran: string[] = []
    const runTool = async (name: string, args: string) => {
      ran.push(`${name} ${args}`)
      return { content: 'Added "call dentist" to Thursday.', error: false }
    }
    const result = await runAgent({ provider, tools: [], runTool, messages: start })

    expect(ran).toEqual(['add_items {"text":"call dentist","where":"Thursday"}'])
    expect(result.text).toBe('Added it to Thursday.')
    // The second request carried the tool call and its result, linked by id.
    expect(seen[1].slice(-2)).toEqual([
      { role: 'assistant', content: null, tool_calls: [call('c1', 'add_items', { text: 'call dentist', where: 'Thursday' })] },
      { role: 'tool', tool_call_id: 'c1', content: 'Added "call dentist" to Thursday.' },
    ])
  })

  it('runs every tool when the model asks for several at once', async () => {
    const { provider, seen } = fakeProvider([
      { content: null, toolCalls: [call('a', 'move_item', { item: 'Email Sam' }), call('b', 'move_item', { item: 'Book flights' })] },
      { content: 'Moved both.', toolCalls: [] },
    ])
    const runTool = async (_name: string, args: string) => ({ content: `moved ${JSON.parse(args).item}`, error: false })
    await runAgent({ provider, tools: [], runTool, messages: start })
    expect(seen[1].filter((m) => m.role === 'tool')).toEqual([
      { role: 'tool', tool_call_id: 'a', content: 'moved Email Sam' },
      { role: 'tool', tool_call_id: 'b', content: 'moved Book flights' },
    ])
  })

  it('passes a tool error back to the model instead of stopping', async () => {
    const { provider, seen } = fakeProvider([
      { content: null, toolCalls: [call('x', 'complete_item', { item: 'nope' })] },
      { content: 'I could not find that item.', toolCalls: [] },
    ])
    const runTool = async () => ({ content: 'No item matches "nope".', error: true })
    const result = await runAgent({ provider, tools: [], runTool, messages: start })
    expect(seen[1].at(-1)).toEqual({ role: 'tool', tool_call_id: 'x', content: 'No item matches "nope".' })
    expect(result.text).toBe('I could not find that item.')
  })

  it('stops after maxRounds when the model keeps calling tools', async () => {
    const forever = Array.from({ length: 10 }, (_, i) => ({ content: null, toolCalls: [call(`r${i}`, 'get_items', {})] }))
    const { provider, seen } = fakeProvider(forever)
    const runTool = async () => ({ content: 'items', error: false })
    const result = await runAgent({ provider, tools: [], runTool, messages: start, maxRounds: 3 })
    expect(seen).toHaveLength(3)
    expect(result.text).not.toBe('')
  })

  it('does not change the messages array it was given', async () => {
    const { provider } = fakeProvider([{ content: 'Hi', toolCalls: [] }])
    const messages = structuredClone(start)
    await runAgent({ provider, tools: [], runTool: async () => ({ content: '', error: false }), messages })
    expect(messages).toEqual(start)
  })
})
