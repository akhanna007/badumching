import { geminiConfig, type ProviderConfig } from './provider'
import type { Engine } from './settings'

/** The provider config for the chosen engine, or what is missing as a sentence the person can act on. */
export function chooseConfig(engine: Engine, custom: ProviderConfig, geminiKey: string | undefined): ProviderConfig | { missing: string } {
  if (engine === 'gemini') {
    return geminiKey ? geminiConfig(geminiKey) : { missing: 'Add a Gemini key under Voice & chat first.' }
  }
  const absent = [!custom.baseUrl.trim() && 'endpoint', !custom.model.trim() && 'model', !custom.apiKey.trim() && 'API key'].filter(Boolean)
  if (absent.length) return { missing: `The custom engine needs: ${absent.join(', ')}. Set them under Voice & chat.` }
  return { baseUrl: custom.baseUrl.trim(), model: custom.model.trim(), apiKey: custom.apiKey.trim(), ...(custom.viaServer ? { viaServer: true } : {}) }
}

/** A friendly name for an OpenAI-compatible endpoint, from its host: "Azure", "Gemini", "OpenAI", or "Custom". */
export function providerName(baseUrl: string): string {
  let host = ''
  try {
    host = new URL(baseUrl.trim()).hostname
  } catch {
    return 'Custom'
  }
  if (/\.(openai\.azure|services\.ai\.azure|cognitiveservices\.azure)\.com$/.test(host)) return 'Azure'
  if (host === 'generativelanguage.googleapis.com') return 'Gemini'
  if (host === 'api.openai.com') return 'OpenAI'
  return 'Custom'
}
