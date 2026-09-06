/**
 * Minimal typings for the WebMCP proposal (document.modelContext), enough for what this app uses.
 * Spec: https://webmachinelearning.github.io/webmcp/
 */
interface ModelContextToolAnnotations {
  readOnlyHint?: boolean
  consequentialHint?: boolean
  untrustedContentHint?: boolean
}

interface ModelContextTool {
  name: string
  title?: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: ModelContextToolAnnotations
  /** Whatever this returns is serialised and handed to the agent; plain strings read best. */
  execute: (input: Record<string, unknown>, client?: { signal?: AbortSignal }) => unknown | Promise<unknown>
}

interface ModelContextRegisteredTool {
  name: string
  title?: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: ModelContextToolAnnotations
}

interface ModelContext {
  registerTool(tool: ModelContextTool, options?: { signal?: AbortSignal; exposedTo?: string[] }): void | Promise<void>
  getTools(options?: { fromOrigins?: string[] }): Promise<ModelContextRegisteredTool[]>
  executeTool(tool: ModelContextRegisteredTool, input: string, options?: { signal?: AbortSignal }): Promise<unknown>
}

interface Document {
  modelContext?: ModelContext
}
