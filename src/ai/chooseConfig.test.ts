import { describe, expect, it } from 'vitest'
import { chooseConfig } from './chooseConfig'

const empty = { baseUrl: '', model: '', apiKey: '' }
const github = { baseUrl: ' /proxy/github-models/inference ', model: 'openai/gpt-4.1-mini', apiKey: 'tok ' }

describe('chooseConfig', () => {
  it('uses Gemini with its key', () => {
    expect(chooseConfig('gemini', empty, 'g-key')).toMatchObject({ apiKey: 'g-key', baseUrl: expect.stringContaining('generativelanguage') })
  })

  it('asks for a Gemini key when there is none', () => {
    expect(chooseConfig('gemini', github, undefined)).toEqual({ missing: expect.stringContaining('Gemini key') })
  })

  it('uses the custom engine, trimmed', () => {
    expect(chooseConfig('custom', github, 'g-key')).toEqual({ baseUrl: '/proxy/github-models/inference', model: 'openai/gpt-4.1-mini', apiKey: 'tok' })
  })

  it('names every missing custom field', () => {
    expect(chooseConfig('custom', { ...empty, model: 'x' }, 'g-key')).toEqual({ missing: expect.stringMatching(/endpoint, API key/) })
  })
})
