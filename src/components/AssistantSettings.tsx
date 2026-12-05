import { useState } from 'react'
import { useStore } from '../store'
import { Modal } from './Modal'
import { AgentEngineSettings } from './AgentEngineSettings'
import { GeminiKeySteps } from '../ai/geminiHelp'

/** Voice & chat setup: the model behind it is Gemini, so its key goes here and stays on this device. */
export function AssistantSettings({ onClose }: { onClose: () => void }) {
  const geminiKey = useStore((s) => s.data.settings.geminiKey)
  const setGeminiKey = useStore((s) => s.setGeminiKey)
  const [keyInput, setKeyInput] = useState(geminiKey ?? '')

  return (
    <Modal label="Voice and chat settings" onClose={onClose}>
      <div className="modal">
        <h2>Voice &amp; chat</h2>
        <p className="modal-sub">Talk or type to your planner. It hears, speaks and acts through the same tools the page offers agents.</p>

        <div className="field">
          <label>Gemini API key</label>
          <input
            className="text-field"
            type="password"
            value={keyInput}
            placeholder="AIzaSy..."
            autoFocus
            onChange={(e) => setKeyInput(e.target.value)}
          />
          <p className="field-help">
            Get a key from{' '}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>
              Google AI Studio
            </a>
            . It is stored in this browser only and never uploaded to the cloud database.
          </p>
          <details className="gemini-help" open={!geminiKey}>
            <summary>How to get a free key (about 2 minutes)</summary>
            <GeminiKeySteps />
          </details>
        </div>

        <AgentEngineSettings />

        <div className="modal-actions">
          {geminiKey && (
            <button
              className="ghost-btn danger"
              onClick={() => {
                setGeminiKey(undefined)
                onClose()
              }}
            >
              Disconnect
            </button>
          )}
          <button className="ghost-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary-btn"
            disabled={!keyInput.trim()}
            onClick={() => {
              setGeminiKey(keyInput.trim() || undefined)
              onClose()
            }}
          >
            Save key
          </button>
        </div>
      </div>
    </Modal>
  )
}
