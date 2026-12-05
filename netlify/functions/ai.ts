/**
 * POST /api/ai: forwards one chat-completions request to an AI provider, for providers that refuse
 * calls straight from a browser (CORS). Bring your own key: the caller's own key arrives in the
 * Authorization header and is passed on, never stored or logged. The provider's base URL arrives in
 * x-ai-base-url and must be one of the hosts below, so this can't be used as an open proxy.
 *
 * Runs as a Netlify Function when deployed, and inside the Vite dev server locally (vite.config.ts).
 */

const ALLOWED_HOSTS = [
  /^[a-z0-9-]+\.openai\.azure\.com$/,
  /^[a-z0-9-]+\.services\.ai\.azure\.com$/,
  /^[a-z0-9-]+\.cognitiveservices\.azure\.com$/,
  /^generativelanguage\.googleapis\.com$/,
]

const MAX_BODY = 1_000_000

const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { message } }), { status, headers: { 'content-type': 'application/json' } })

/** The provider URL to call, or null when the base URL is missing or not an allowed host. */
export function targetUrl(base: string | null): URL | null {
  if (!base) return null
  let url: URL
  try {
    url = new URL(`${base.replace(/\/+$/, '')}/chat/completions`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
  return ALLOWED_HOSTS.some((h) => h.test(url.hostname)) ? url : null
}

export async function handleAi(req: Request): Promise<Response> {
  if (req.method !== 'POST') return fail(405, 'Use POST.')
  const target = targetUrl(req.headers.get('x-ai-base-url'))
  if (!target) return fail(400, 'x-ai-base-url must be an https Azure AI or Gemini endpoint.')
  const auth = req.headers.get('authorization')
  if (!auth?.startsWith('Bearer ') || auth.length < 12) return fail(401, 'Send your API key as Authorization: Bearer <key>.')
  const body = await req.text()
  if (body.length > MAX_BODY) return fail(413, 'Request too large.')

  const headers: Record<string, string> = { 'content-type': 'application/json', authorization: auth }
  // Azure endpoints read the key from api-key; sending both covers either style.
  if (target.hostname.endsWith('.azure.com')) headers['api-key'] = auth.slice('Bearer '.length)

  let upstream: Response
  try {
    upstream = await fetch(target, { method: 'POST', headers, body })
  } catch {
    return fail(502, `Could not reach ${target.hostname}.`)
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
  })
}

export default handleAi

/** Netlify: serve this function at /api/ai. */
export const config = { path: '/api/ai' }
