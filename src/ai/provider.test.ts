import { afterEach, describe, expect, it, vi } from 'vitest'
import { openAiCompatible } from './provider'

const provider = openAiCompatible({ baseUrl: 'https://example.test/v1/', apiKey: 'k', model: 'm' })
const reply = (body: string, status = 200) => vi.fn(async () => new Response(body, { status }))

afterEach(() => vi.unstubAllGlobals())

describe('openAiCompatible', () => {
  it('posts the conversation and reads back words and tool calls', async () => {
    const call = { id: 'c', type: 'function', function: { name: 'get_items', arguments: '{}' } }
    const fetch = reply(JSON.stringify({ choices: [{ message: { content: 'hi', tool_calls: [call] } }] }))
    vi.stubGlobal('fetch', fetch)
    expect(await provider.chat([{ role: 'user', content: 'yo' }], [])).toEqual({ content: 'hi', toolCalls: [call] })
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://example.test/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k')
    expect(JSON.parse(init.body as string)).toEqual({ model: 'm', messages: [{ role: 'user', content: 'yo' }] })
  })

  it('reports an API error with its message', async () => {
    vi.stubGlobal('fetch', reply(JSON.stringify({ error: { message: 'Bad credentials' } }), 401))
    await expect(provider.chat([], [])).rejects.toThrow('401: Bad credentials')
  })

  it('treats a 200 that is not a chat completion as an error', async () => {
    vi.stubGlobal('fetch', reply('OK'))
    await expect(provider.chat([], [])).rejects.toThrow(/Unexpected reply .*OK/)
  })
})
