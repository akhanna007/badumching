import type { ChatMessage, Provider, ToolDefinition, ToolResult } from './types'

export interface AgentOptions {
  provider: Provider
  tools: ToolDefinition[]
  /** Runs one tool. Passed in (not imported) so tests can use a fake. */
  runTool: (name: string, argsJson: string) => Promise<ToolResult>
  /** The conversation so far: system prompt, earlier turns, and the new user message last. */
  messages: ChatMessage[]
  /** Safety limit: give up after this many calls to the model. */
  maxRounds?: number
}

export interface AgentResult {
  /** The model's final words to the person. */
  text: string
  /** The whole conversation including every tool call and result, to continue from next time. */
  messages: ChatMessage[]
}

/**
 * The agent loop: ask the model; if it asks for tools, run them, add the results, and ask again;
 * stop when it answers in plain words.
 */
export async function runAgent({ provider, tools, runTool, messages, maxRounds = 8 }: AgentOptions): Promise<AgentResult> {
  // Our own copy, so the caller's array is never changed.
  const conversation: ChatMessage[] = [...messages]

  for (let round = 0; round < maxRounds; round++) {
    // The model sees the whole conversation every time: it remembers nothing between calls.
    const reply = await provider.chat(conversation, tools)

    conversation.push(
      reply.toolCalls.length
        ? { role: 'assistant', content: reply.content, tool_calls: reply.toolCalls }
        : { role: 'assistant', content: reply.content },
    )

    // No tool requests: the model has answered.
    if (reply.toolCalls.length === 0) {
      return { text: reply.content ?? '', messages: conversation }
    }

    // Run each requested tool; the id tells the model which result belongs to which request.
    // A failed tool still goes back as a result, so the model can read the error and recover.
    for (const call of reply.toolCalls) {
      const result = await runTool(call.function.name, call.function.arguments)
      conversation.push({ role: 'tool', tool_call_id: call.id, content: result.content })
    }
  }

  return {
    text: `Stopped after ${maxRounds} steps without a final answer. Some changes may have been made; you can undo them.`,
    messages: conversation,
  }
}
