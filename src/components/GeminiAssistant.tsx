import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { GeminiLiveClient, type ChatMessage, type LiveStatus } from '../geminiLive'
import { GeminiSettings } from './GeminiSettings'

const STATUS_LABEL: Record<LiveStatus, string> = {
  idle: 'Not connected',
  connecting: 'Connecting…',
  ready: 'Connected',
  error: 'Connection problem',
}

function Sparkle({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 1.5a.5.5 0 0 1 .5.5c0 3 2.5 5.5 5.5 5.5a.5.5 0 0 1 0 1c-3 0-5.5 2.5-5.5 5.5a.5.5 0 0 1-1 0c0-3-2.5-5.5-5.5-5.5a.5.5 0 0 1 0-1c3 0 5.5-2.5 5.5-5.5a.5.5 0 0 1 .5-.5z" />
      <path d="M12 2.5a.3.3 0 0 1 .3.3c0 1 .8 1.8 1.8 1.8a.3.3 0 0 1 0 .6c-1 0-1.8.8-1.8 1.8a.3.3 0 0 1-.6 0c0-1-.8-1.8-1.8-1.8a.3.3 0 0 1 0-.6c1 0 1.8-.8 1.8-1.8a.3.3 0 0 1 .3-.3z" opacity=".8" />
    </svg>
  )
}

function Message({ m }: { m: ChatMessage }) {
  if (m.role === 'system') {
    return (
      <div className="gemini-msg-row system">
        <p className="gemini-system">{m.text}</p>
      </div>
    )
  }
  if (m.role === 'tool') {
    const [first, ...rest] = m.text.split('\n')
    return (
      <div className="gemini-msg-row model">
        <div className={'gemini-tool-badge' + (m.tool?.error ? ' error' : '')} title={rest.length ? m.text : undefined}>
          <span className="gemini-tool-name">{m.tool?.name}</span>
          <span className="gemini-tool-result">{first}{rest.length ? ' …' : ''}</span>
        </div>
      </div>
    )
  }
  return (
    <div className={`gemini-msg-row ${m.role}`}>
      <div className="gemini-bubble">
        <p>{m.text}</p>
      </div>
    </div>
  )
}

/**
 * The Gemini side panel: a live session that hears, speaks and types, and acts on the planner
 * through the same tools the page offers WebMCP agents. Typing works on its own; the microphone
 * is a switch on top of it.
 */
export function GeminiAssistant() {
  const open = useStore((s) => s.geminiAssistantOpen)
  const setOpen = useStore((s) => s.setGeminiAssistantOpen)
  const geminiKey = useStore((s) => s.data.settings.geminiKey)

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState<LiveStatus>('idle')
  const [micOn, setMicOn] = useState(false)
  const [muted, setMuted] = useState(false)
  const [level, setLevel] = useState(0)
  const [modelDraft, setModelDraft] = useState('')
  const [userDraft, setUserDraft] = useState('')

  const clientRef = useRef<GeminiLiveClient | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, modelDraft, userDraft])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  // A new key means a new session; unmounting ends the current one.
  useEffect(
    () => () => {
      clientRef.current?.disconnect()
      clientRef.current = null
    },
    [geminiKey],
  )

  /** The session, made on first use; without a key the settings open instead. */
  const client = (): GeminiLiveClient | null => {
    if (!geminiKey) {
      setSettingsOpen(true)
      return null
    }
    if (clientRef.current) return clientRef.current
    const c = new GeminiLiveClient(geminiKey, {
      onStatus: setStatus,
      onMessage: (m) => setMessages((prev) => [...prev, m]),
      onModelDraft: setModelDraft,
      onUserDraft: setUserDraft,
      onMicChange: setMicOn,
      onLevel: (rms) => setLevel(Math.min(1, rms * 4)),
    })
    clientRef.current = c
    return c
  }

  const send = () => {
    const t = draft.trim()
    if (!t) return
    client()?.sendText(t)
    setDraft('')
  }

  const toggleMic = () => {
    const c = client()
    if (!c) return
    if (micOn) c.stopMic()
    else void c.startMic()
  }

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    clientRef.current?.setMuted(next)
  }

  const endSession = () => {
    clientRef.current?.disconnect()
    clientRef.current = null
    setModelDraft('')
    setUserDraft('')
    setLevel(0)
  }

  const live = status === 'connecting' || status === 'ready'

  if (!open) {
    return (
      <>
        <button className="gemini-launcher" title="Open Gemini Assistant" aria-label="Open Gemini Assistant" onClick={() => setOpen(true)}>
          <Sparkle />
        </button>
        {settingsOpen && <GeminiSettings onClose={() => setSettingsOpen(false)} />}
      </>
    )
  }

  return (
    <>
      <aside
        className="gemini-panel"
        aria-label="Gemini Assistant"
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
        }}
      >
        <div className="gemini-header">
          <div className="gemini-header-title">
            <Sparkle className="gemini-sparkle-icon" />
            <span>Gemini Assistant</span>
          </div>
          {geminiKey && (
            <span className={'gemini-status ' + status}>
              <span className={'cal-dot' + (status === 'ready' ? ' on' : '')} />
              {STATUS_LABEL[status]}
            </span>
          )}
          <button className="gemini-close-btn" aria-label="Close" onClick={() => setOpen(false)}>
            &times;
          </button>
        </div>

        {!geminiKey ? (
          <div className="gemini-setup-card">
            <div className="gemini-setup-icon">✨</div>
            <h3>Your planner, by voice</h3>
            <p>Talk or type to Gemini to read, plan and tidy your week. It acts through the same tools the page offers agents.</p>
            <button className="primary-btn" onClick={() => setSettingsOpen(true)}>
              Enter Gemini API key
            </button>
          </div>
        ) : (
          <div className="gemini-body">
            <div className="gemini-chat-container">
              {messages.length === 0 && !modelDraft && !userDraft && (
                <div className="gemini-empty-chat">
                  <p>Try saying or typing:</p>
                  <ul>
                    <li>“What’s on my week?”</li>
                    <li>“Add ‘buy milk’ to tomorrow, half an hour.”</li>
                    <li>“Walk me through the stuff I keep pushing.”</li>
                  </ul>
                </div>
              )}
              {messages.map((m) => (
                <Message key={m.id} m={m} />
              ))}
              {userDraft && (
                <div className="gemini-msg-row user live">
                  <div className="gemini-bubble">
                    <p>{userDraft}</p>
                  </div>
                </div>
              )}
              {modelDraft && (
                <div className="gemini-msg-row model live">
                  <div className="gemini-bubble">
                    <p>{modelDraft}</p>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            <div className="gemini-footer">
              {micOn && (
                <div className="gemini-visualizer-box">
                  <div
                    className={`gemini-orb ${status}`}
                    style={{
                      boxShadow: `0 0 ${12 + level * 40}px var(--accent-soft)`,
                      transform: `scale(${1 + level * 0.5})`,
                    }}
                  />
                  <span className="gemini-status-text">{status === 'ready' ? 'Listening' : STATUS_LABEL[status]}</span>
                </div>
              )}
              <div className="gemini-controls-row">
                <button
                  className={'ghost-btn gemini-mic-btn' + (micOn ? ' on' : '')}
                  aria-pressed={micOn}
                  title={micOn ? 'Stop listening' : 'Talk to Gemini'}
                  onClick={toggleMic}
                >
                  {micOn ? 'Stop voice' : 'Start voice'}
                </button>
                {live && (
                  <button className="ghost-btn" aria-pressed={muted} title={muted ? 'Let Gemini speak' : 'Keep Gemini quiet; replies still show as text'} onClick={toggleMute}>
                    {muted ? 'Unmute' : 'Mute'}
                  </button>
                )}
                {live && (
                  <button className="ghost-btn subtle" title="Close the session" onClick={endSession}>
                    End
                  </button>
                )}
              </div>
              <div className="gemini-input-row">
                <input
                  ref={inputRef}
                  className="text-field"
                  type="text"
                  value={draft}
                  placeholder="Ask or tell Gemini…"
                  aria-label="Message to Gemini"
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) send()
                  }}
                />
                <button className="primary-btn gemini-send-btn" onClick={send} disabled={!draft.trim()}>
                  Send
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
      {settingsOpen && <GeminiSettings onClose={() => setSettingsOpen(false)} />}
    </>
  )
}
