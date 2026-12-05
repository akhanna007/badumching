import { describe, expect, it } from 'vitest'
import { chooseConfig } from './chooseConfig'

const empty = { baseUrl: '', model: '', apiKey: '' }
const custom = { baseUrl: ' https://r.openai.azure.com/openai/v1 ', model: 'gpt-4.1-mini', apiKey: 'tok ' }

describe('chooseConfig', () => {
  it('uses Gemini with its key', () => {
    expect(chooseConfig('gemini', empty, 'g-key')).toMatchObject({ apiKey: 'g-key', baseUrl: expect.stringContaining('generativelanguage') })
  })

  it('asks for a Gemini key when there is none', () => {
    expect(chooseConfig('gemini', custom, undefined)).toEqual({ missing: expect.stringContaining('Gemini key') })
  })

  it('uses the custom engine, trimmed', () => {
    expect(chooseConfig('custom', custom, 'g-key')).toEqual({ baseUrl: 'https://r.openai.azure.com/openai/v1', model: 'gpt-4.1-mini', apiKey: 'tok' })
  })

  it('keeps the send-through-server choice', () => {
    expect(chooseConfig('custom', { ...custom, viaServer: true }, undefined)).toMatchObject({ viaServer: true })
  })

  it('names every missing custom field', () => {
    expect(chooseConfig('custom', { ...empty, model: 'x' }, 'g-key')).toEqual({ missing: expect.stringMatching(/endpoint, API key/) })
  })
})
