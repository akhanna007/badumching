import type { ChatMessage as PanelMessage } from '../geminiLive'
import { useStore } from '../store'
import { runAgent } from './agentLoop'
import { chooseConfig } from './chooseConfig'
import { openAiCompatible, type ProviderConfig } from './provider'
import { useAgentSettings } from './settings'
import { plannerSystemPrompt, plannerTools, runPlannerTool } from './tools'
import type { ChatMessage, Provider, ToolResult } from './types'

const uid = () => Math.random().toString(36).slice(2, 10)

export interface AgentChatDeps {
  /** The engine to use right now, or what is missing. */
  config: () => ProviderConfig | { missing: string }
  makeProvider: (config: ProviderConfig) => Provider
  runTool: (name: string, argsJson: string) => Promise<ToolResult>
  systemPrompt: () => string
}

const defaults: AgentChatDeps = {
  config: () => {
    const { engine, custom } = useAgentSettings.getState()
    return chooseConfig(engine, custom, useStore.getState().data.settings.geminiKey)
  },
  makeProvider: openAiCompatible,
  runTool: runPlannerTool,
  systemPrompt: plannerSystemPrompt,
}

/**
 * Our agent loop as a conversation for the assistant panel: it keeps the history between turns
 * and reports each step as a panel message (the user's words, a receipt per tool, the reply).
 */
export class AgentChat {
  private history: ChatMessage[] = []
  private busy = false
  private deps: AgentChatDeps

  constructor(deps: Partial<AgentChatDeps> = {}) {
    this.deps = { ...defaults, ...deps }
  }

  /** Ask one thing. Ignored while the previous question is still being answered. */
  async send(text: string, onMessage: (m: PanelMessage) => void): Promise<void> {
    const t = text.trim()
    if (!t || this.busy) return
    const config = this.deps.config()
    if ('missing' in config) {
      onMessage({ id: uid(), role: 'system', text: config.missing })
      return
    }
    onMessage({ id: uid(), role: 'user', text: t })
    if (!this.history.length) this.history = [{ role: 'system', content: this.deps.systemPrompt() }]

    this.busy = true
    try {
      const result = await runAgent({
        provider: this.deps.makeProvider(config),
        tools: plannerTools(),
        runTool: async (name, args) => {
          const store = useStore.getState()
          const before = store.historySerial()
          const r = await this.deps.runTool(name, args)
          // Whether the call changed the planner, and where undo stands after it: the panel's Undo button needs both.
          const changed = useStore.getState().historySince(before) > 0
          onMessage({ id: uid(), role: 'tool', text: r.content, tool: { name, error: r.error, changed, history: useStore.getState().historySerial() } })
          return r
        },
        messages: [...this.history, { role: 'user', content: t }],
      })
      this.history = result.messages
      if (result.text.trim()) onMessage({ id: uid(), role: 'model', text: result.text.trim() })
    } catch (e) {
      onMessage({ id: uid(), role: 'system', text: `Couldn't reach ${config.model}: ${(e as Error).message}` })
    } finally {
      this.busy = false
    }
  }

  /** Forget the conversation. */
  reset() {
    this.history = []
  }
}
