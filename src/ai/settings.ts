import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ProviderConfig } from './provider'

/**
 * Which model our agent loop talks to. Kept in its own localStorage entry, outside the planner
 * document, so the API key can never be swept up by Supabase sync.
 */
export type Engine = 'gemini' | 'custom'

export interface AgentSettings {
  engine: Engine
  /** Any OpenAI-compatible API, such as Azure AI Foundry. */
  custom: ProviderConfig
  setEngine(engine: Engine): void
  setCustom(patch: Partial<ProviderConfig>): void
}

export const useAgentSettings = create<AgentSettings>()(
  persist(
    (set) => ({
      engine: 'gemini',
      custom: { baseUrl: '', model: '', apiKey: '' },
      setEngine: (engine) => set({ engine }),
      setCustom: (patch) => set((s) => ({ custom: { ...s.custom, ...patch } })),
    }),
    { name: 'badumching:agent-settings' },
  ),
)
