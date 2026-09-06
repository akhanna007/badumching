import { useWebMCP } from 'use-webmcp-tool'
import { clipOutput, TOOL_SPECS, type ToolSpec } from '../webmcp'

/** One hook call per tool: registered while mounted, gone when not, errors turned into results. */
function ToolRegistration({ spec }: { spec: ToolSpec }) {
  useWebMCP({
    name: spec.name,
    description: spec.description,
    inputSchema: spec.inputSchema,
    annotations: spec.annotations,
    execute: spec.execute,
    formatOutput: (result) => clipOutput(String(result)),
  })
  return null
}

/** Mounts the planner's WebMCP tools for the life of the app. Renders nothing. */
export function WebMcpTools() {
  return (
    <>
      {TOOL_SPECS.map((spec) => (
        <ToolRegistration key={spec.name} spec={spec} />
      ))}
    </>
  )
}
