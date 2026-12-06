import { useAgentSettings, type Engine } from '../ai/settings'
import { providerName } from '../ai/chooseConfig'
import './AgentEngineSettings.css'

const ENGINES: { id: Engine; label: string }[] = [
  { id: 'gemini', label: 'Gemini' },
  { id: 'custom', label: 'Azure or other' },
]

/** Which model our agent loop uses. Saves as you type, to this browser only. */
export function AgentEngineSettings() {
  const { engine, custom, setEngine, setCustom } = useAgentSettings()

  return (
    <div className="field agent-engine">
      <label>Typed chat uses</label>
      <div className="theme-seg" role="group" aria-label="Chat engine">
        {ENGINES.map((e) => (
          <button key={e.id} className={engine === e.id ? 'active' : ''} onClick={() => setEngine(e.id)}>
            {e.label}
          </button>
        ))}
      </div>
      <p className="agent-note">
        Typing in the assistant goes to{' '}
        <strong>{engine === 'gemini' ? 'Gemini' : `${providerName(custom.baseUrl)}${custom.model.trim() ? ` (${custom.model.trim()})` : ''}`}</strong>. Voice always
        uses Gemini Live.
      </p>

      {engine === 'custom' && (
        <>
          <label htmlFor="agent-endpoint">Endpoint</label>
          <input
            id="agent-endpoint"
            className="text-field"
            value={custom.baseUrl}
            placeholder="https://<resource>.openai.azure.com/openai/v1"
            onChange={(e) => setCustom({ baseUrl: e.target.value })}
          />
          <label htmlFor="agent-model">Model or deployment</label>
          <input
            id="agent-model"
            className="text-field"
            value={custom.model}
            placeholder="gpt-4.1-mini"
            onChange={(e) => setCustom({ model: e.target.value })}
          />
          <label htmlFor="agent-key">API key</label>
          <input
            id="agent-key"
            className="text-field"
            type="password"
            value={custom.apiKey}
            onChange={(e) => setCustom({ apiKey: e.target.value })}
          />
          <label className="agent-check">
            <input type="checkbox" checked={!!custom.viaServer} onChange={(e) => setCustom({ viaServer: e.target.checked })} />
            Send through this site’s server
          </label>
          <p className="field-help">
            Turn on if the endpoint refuses calls from the browser (a CORS error). Your key is forwarded, never stored. Works for
            Azure AI and Gemini endpoints.
          </p>
          <p className="field-help">
            Any OpenAI-compatible endpoint, such as Azure AI Foundry. Saves as you type, in this browser only and apart from your
            planner, so sync never uploads it.
          </p>
        </>
      )}
    </div>
  )
}
