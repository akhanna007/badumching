import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleAi, targetUrl } from '../../netlify/functions/ai'

afterEach(() => vi.unstubAllGlobals())

const post = (headers: Record<string, string>, body = '{"model":"m","messages":[]}') =>
  new Request('http://site.test/api/ai', { method: 'POST', headers, body })

describe('targetUrl', () => {
  it('allows Azure and Gemini endpoints', () => {
    expect(targetUrl('https://my-res.openai.azure.com/openai/v1/')?.href).toBe('https://my-res.openai.azure.com/openai/v1/chat/completions')
    expect(targetUrl('https://my-res.services.ai.azure.com/models')).not.toBeNull()
    expect(targetUrl('https://generativelanguage.googleapis.com/v1beta/openai')).not.toBeNull()
  })

  it('refuses anything else', () => {
    expect(targetUrl(null)).toBeNull()
    expect(targetUrl('http://my-res.openai.azure.com/openai/v1')).toBeNull() // not https
    expect(targetUrl('https://evil.example.com/v1')).toBeNull()
    expect(targetUrl('https://openai.azure.com.evil.example/v1')).toBeNull()
    expect(targetUrl('https://user:pw@my-res.openai.azure.com/v1')).toBeNull()
    expect(targetUrl('https://my-res.openai.azure.com:8443/v1')).toBeNull()
    expect(targetUrl('not a url')).toBeNull()
  })
})

describe('handleAi', () => {
  it('forwards the request with the caller’s key and returns the provider’s answer', async () => {
    const fetch = vi.fn(async () => new Response('{"choices":[]}', { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetch)
    const res = await handleAi(post({ 'x-ai-base-url': 'https://my-res.openai.azure.com/openai/v1', authorization: 'Bearer secret-key-123' }))
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('{"choices":[]}')
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit]
    expect(url.href).toBe('https://my-res.openai.azure.com/openai/v1/chat/completions')
    expect(init.headers).toMatchObject({ authorization: 'Bearer secret-key-123', 'api-key': 'secret-key-123' })
    expect(init.body).toBe('{"model":"m","messages":[]}')
  })

  it('passes provider errors through with their status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":{"message":"bad key"}}', { status: 401 })))
    const res = await handleAi(post({ 'x-ai-base-url': 'https://generativelanguage.googleapis.com/v1beta/openai', authorization: 'Bearer secret-key-123' }))
    expect(res.status).toBe(401)
  })

  it('rejects a host that is not allowed, without calling out', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const res = await handleAi(post({ 'x-ai-base-url': 'https://evil.example.com', authorization: 'Bearer secret-key-123' }))
    expect(res.status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('needs a key and POST', async () => {
    expect((await handleAi(post({ 'x-ai-base-url': 'https://my-res.openai.azure.com/v1' }))).status).toBe(401)
    expect((await handleAi(new Request('http://site.test/api/ai'))).status).toBe(405)
  })
})
