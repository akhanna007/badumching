import { useStore } from '../store'
import { runAgent } from './agentLoop'
import { chooseConfig } from './chooseConfig'
import { openAiCompatible } from './provider'
import { useAgentSettings } from './settings'
import { plannerSystemPrompt, plannerTools, runPlannerTool } from './tools'
import type { ChatMessage } from './types'

/**
 * Development only: try the agent loop from the browser console before there is any UI.
 *   await agent('add call dentist to Thursday')
 *   agent.reset()   // start a fresh conversation
 * Uses the engine chosen under Voice & chat (Gemini, or a custom OpenAI-compatible endpoint).
 */
let history: ChatMessage[] = []

async function agent(text: string): Promise<string> {
  const { engine, custom } = useAgentSettings.getState()
  const config = chooseConfig(engine, custom, useStore.getState().data.settings.geminiKey)
  if ('missing' in config) return config.missing
  console.log(`🤖 ${engine}: ${config.model}`)
  if (!history.length) history = [{ role: 'system', content: plannerSystemPrompt() }]
  const result = await runAgent({
    provider: openAiCompatible(config),
    tools: plannerTools(),
    runTool: async (name, args) => {
      const r = await runPlannerTool(name, args)
      console.log(`🔧 ${name}(${args}) →`, r.content)
      return r
    },
    messages: [...history, { role: 'user', content: text }],
  })
  history = result.messages
  return result.text
}
agent.reset = () => {
  history = []
}

;(window as unknown as { agent: typeof agent }).agent = agent
