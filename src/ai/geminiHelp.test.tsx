import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { GeminiKeySteps, GeminiSetupGuide } from './geminiHelp'

describe('Gemini help', () => {
  it('gives four steps, the free and privacy notes, and safe links', () => {
    const html = renderToStaticMarkup(<GeminiKeySteps />)
    expect(html.match(/<li>/g)).toHaveLength(4)
    expect(html).toContain('no card needed')
    expect(html).toContain('Google may use what you send')
    expect(html).toContain('href="https://aistudio.google.com/apikey"')
    expect(html).toContain('href="https://ai.google.dev/gemini-api/terms"')
    // Links open in a new tab without handing that tab a reference back to this one.
    expect(html.match(/rel="noopener noreferrer"/g)).toHaveLength(2)
  })

  it('includes the steps and the common errors in the guide', () => {
    const html = renderToStaticMarkup(<GeminiSetupGuide />)
    expect(html).toContain('Create API key')
    for (const e of ['Not set up', '400', '429', 'Model no longer available']) expect(html).toContain(e)
  })
})
