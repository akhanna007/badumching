/**
 * The shapes our agent loop speaks: the OpenAI chat-completions format, which Gemini, GitHub Models
 * and Azure AI Foundry all accept. One format, many providers.
 */

/** A tool call the model asks for. `arguments` is a JSON string, exactly as the API sends it. */
export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  /** The model's turn: words, tool calls, or both. */
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  /** The result of one tool call, matched to it by id. */
  | { role: 'tool'; tool_call_id: string; content: string }

/** A tool as the model sees it: a name, when to use it, and the arguments it takes. */
export interface ToolDefinition {
  type: 'function'
  function: { name: string; description: string; parameters: object }
}

/** What one call to the model gives back. */
export interface ModelReply {
  content: string | null
  toolCalls: ToolCall[]
}

/** Anything that can answer a conversation: a real API, or a fake one in tests. */
export interface Provider {
  chat(messages: ChatMessage[], tools: ToolDefinition[]): Promise<ModelReply>
}

/** The result of running one tool: the text to hand back to the model, and whether it failed. */
export interface ToolResult {
  content: string
  error: boolean
}
