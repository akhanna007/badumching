import { useState } from 'react'
import { useStore } from '../store'

export function GeminiSettings({ onClose }: { onClose: () => void }) {
  const geminiKey = useStore((s) => s.data.settings.geminiKey)
  const setGeminiKey = useStore((s) => s.setGeminiKey)
  const [keyInput, setKeyInput] = useState(geminiKey ?? '')

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h2>Gemini Assistant</h2>
        <p className="modal-sub">
          Enable a real-time, bidirectional voice, text, and cobrowsing companion.
        </p>

        <div className="field">
          <label>Gemini API Key</label>
          <input
            className="text-field"
            type="password"
            value={keyInput}
            placeholder="AIzaSy..."
            autoFocus
            onChange={(e) => setKeyInput(e.target.value)}
          />
          <p className="field-help">
            Get your API key from the{' '}
            <a
              href="https://aistudio.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--iris-text, #5b5bd6)', textDecoration: 'underline' }}
            >
              Google AI Studio
            </a>
            . This key is stored locally in your browser and is never uploaded to the cloud database.
          </p>
        </div>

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
    </div>
  )
}
