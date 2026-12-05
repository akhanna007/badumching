import { useStore } from '../store'
import { runAgent } from './agentLoop'
import { geminiConfig, openAiCompatible } from './provider'
import { plannerSystemPrompt, plannerTools, runPlannerTool } from './tools'
import type { ChatMessage } from './types'

/**
 * Development only: try the agent loop from the browser console before there is any UI.
 *   await agent('add call dentist to Thursday')
 *   agent.reset()   // start a fresh conversation
 * Uses the Gemini key saved under Voice & chat.
 */
let history: ChatMessage[] = []

async function agent(text: string): Promise<string> {
  const key = useStore.getState().data.settings.geminiKey
  if (!key) return 'Add a Gemini key under Voice & chat first.'
  if (!history.length) history = [{ role: 'system', content: plannerSystemPrompt() }]
  const result = await runAgent({
    provider: openAiCompatible(geminiConfig(key)),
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
