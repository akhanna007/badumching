import type { ChatMessage, ModelReply, Provider, ToolCall, ToolDefinition } from './types'

export interface ProviderConfig {
  /** Everything before /chat/completions, e.g. https://generativelanguage.googleapis.com/v1beta/openai */
  baseUrl: string
  apiKey: string
  model: string
  /** Send through this site's /api/ai server function, for providers that block browsers (CORS). */
  viaServer?: boolean
}

/** This site's forwarding function (netlify/functions/ai.ts; the Vite dev server runs it too). */
export const SERVER_PROXY = '/api/ai'

/** Gemini through its OpenAI-compatible endpoint. */
export const geminiConfig = (apiKey: string): ProviderConfig => ({
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
  apiKey,
  model: 'gemini-3.5-flash-lite',
})

interface CompletionResponse {
  choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[]
  error?: { message?: string }
}

/** A provider for any OpenAI-compatible chat-completions API: one HTTP POST per turn. */
export function openAiCompatible({ baseUrl, apiKey, model, viaServer }: ProviderConfig): Provider {
  const url = viaServer ? SERVER_PROXY : `${baseUrl.replace(/\/$/, '')}/chat/completions`
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }
  // The server function needs to know where to forward to.
  if (viaServer) headers['x-ai-base-url'] = baseUrl
  return {
    async chat(messages: ChatMessage[], tools: ToolDefinition[]): Promise<ModelReply> {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model, messages, ...(tools.length ? { tools } : {}) }),
      })
      const raw = await res.text()
      let body: CompletionResponse | CompletionResponse[] | undefined
      try {
        body = JSON.parse(raw)
      } catch {
        body = undefined
      }
      // Some providers wrap an error response in an array.
      const data = Array.isArray(body) ? body[0] : body
      if (!res.ok) throw new Error(`${res.status}: ${data?.error?.message ?? (raw.slice(0, 200) || res.statusText)}`)
      // A 200 that isn't a chat completion (a bad key, a wrong URL, a network filter) is an error, not an empty answer.
      if (!data?.choices?.length) throw new Error(`Unexpected reply from ${baseUrl}: ${raw.slice(0, 200) || '(empty)'}`)
      const message = data.choices[0].message
      return { content: message?.content ?? null, toolCalls: message?.tool_calls ?? [] }
    },
  }
}
