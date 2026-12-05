import { describe, expect, it } from 'vitest'
import type { ChatMessage as PanelMessage } from '../geminiLive'
import { AgentChat } from './agentChat'
import type { ModelReply, Provider } from './types'

const config = () => ({ baseUrl: 'https://x.test', apiKey: 'k', model: 'test-model' })

function scripted(replies: ModelReply[]): Provider & { calls: number } {
  return {
    calls: 0,
    async chat() {
      this.calls++
      const r = replies.shift()
      if (!r) throw new Error('no more replies')
      return r
    },
  }
}

const collect = () => {
  const seen: PanelMessage[] = []
  return { seen, on: (m: PanelMessage) => seen.push(m) }
}

describe('AgentChat', () => {
  it('shows the question, a receipt per tool, and the reply', async () => {
    const provider = scripted([
      { content: null, toolCalls: [{ id: 'c', type: 'function', function: { name: 'search', arguments: '{"query":"dentist"}' } }] },
      { content: 'It is on Tuesday.', toolCalls: [] },
    ])
    const chat = new AgentChat({ config, makeProvider: () => provider, runTool: async () => ({ content: '1 hit for "dentist"', error: false }), systemPrompt: () => 'sys' })
    const { seen, on } = collect()
    await chat.send('what about dentist?', on)
    expect(seen.map((m) => [m.role, m.text])).toEqual([
      ['user', 'what about dentist?'],
      ['tool', '1 hit for "dentist"'],
      ['model', 'It is on Tuesday.'],
    ])
    expect(seen[1].tool).toMatchObject({ name: 'search', error: false, changed: false })
  })

  it('says what is missing instead of calling a model', async () => {
    const provider = scripted([])
    const chat = new AgentChat({ config: () => ({ missing: 'Add a key.' }), makeProvider: () => provider })
    const { seen, on } = collect()
    await chat.send('hi', on)
    expect(seen).toEqual([{ id: expect.any(String), role: 'system', text: 'Add a key.' }])
    expect(provider.calls).toBe(0)
  })

  it('reports a failed request as a system message', async () => {
    const provider: Provider = { chat: async () => Promise.reject(new Error('401: Bad key')) }
    const chat = new AgentChat({ config, makeProvider: () => provider, systemPrompt: () => 'sys' })
    const { seen, on } = collect()
    await chat.send('hi', on)
    expect(seen.at(-1)).toMatchObject({ role: 'system', text: "Couldn't reach test-model: 401: Bad key" })
  })

  it('remembers earlier turns until reset', async () => {
    const sent: number[] = []
    const provider: Provider = {
      chat: async (messages) => {
        sent.push(messages.length)
        return { content: 'ok', toolCalls: [] }
      },
    }
    const chat = new AgentChat({ config, makeProvider: () => provider, systemPrompt: () => 'sys' })
    const { on } = collect()
    await chat.send('one', on)
    await chat.send('two', on)
    chat.reset()
    await chat.send('three', on)
    // system+user; then system+user+reply+user; after reset, system+user again.
    expect(sent).toEqual([2, 4, 2])
  })
})
