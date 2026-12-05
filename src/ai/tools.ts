import { clipOutput, TOOL_SPECS } from '../webmcp'
import { useStore } from '../store'
import { formatWeekRange, toISODate } from '../week'
import type { ToolDefinition, ToolResult } from './types'

/** The planner's 46 WebMCP tools, in the shape the chat-completions API expects. */
export function plannerTools(): ToolDefinition[] {
  return TOOL_SPECS.map((spec) => ({
    type: 'function',
    function: { name: spec.name, description: spec.description, parameters: spec.inputSchema },
  }))
}

/** Run one planner tool by name. Never throws: a failure becomes text the model can read and act on. */
export async function runPlannerTool(name: string, argsJson: string): Promise<ToolResult> {
  const spec = TOOL_SPECS.find((s) => s.name === name)
  if (!spec) return { content: `No tool called "${name}".`, error: true }
  let args: Record<string, unknown>
  try {
    args = argsJson ? JSON.parse(argsJson) : {}
  } catch {
    return { content: `The arguments for ${name} were not valid JSON.`, error: true }
  }
  try {
    return { content: clipOutput(String(await spec.execute(args))), error: false }
  } catch (e) {
    return { content: (e as Error).message || String(e), error: true }
  }
}

/** What the model needs to know that the tools don't say: today's date, the week, how to behave. */
export function plannerSystemPrompt(): string {
  const { data } = useStore.getState()
  const now = new Date()
  const today = now.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })
  return [
    'You are the assistant inside a personal weekly planner. You act through the tools.',
    data.settings.name ? `The person's name is ${data.settings.name}.` : '',
    `Today is ${today} (${toISODate(now)}). The week runs ${formatWeekRange(data.week.start)}: Monday to Friday, a Weekend card, and Notes for unplanned items.`,
    'Read the plan with a tool before answering about it. Never invent items.',
    'Ask before deleting anything. If a tool reports a problem, say what it said and offer its fix.',
    'Reply briefly, in plain words.',
  ]
    .filter(Boolean)
    .join('\n')
}
