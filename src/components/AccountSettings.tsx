import { useEffect, useRef, useState } from 'react'
import {
  contentCount,
  isStandalone,
  listBackups,
  offerHandoff,
  onTouchScreen,
  restoreBackup,
  signIn,
  signInWithEmailToken,
  signOut,
  syncNow,
  useSync,
  type Backup,
} from '../sync'
import { useStore } from '../store'
import { isEnter } from '../keys'
import { Modal } from './Modal'

/** "Oct 17, 09:42": when the build running here was made. */
export const buildLabel = (): string => {
  try {
    return new Date(__BUILD__).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return 'unknown'
  }
}

function since(ms: number | null): string {
  if (!ms) return ''
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 10) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`
}

/** The address a code went to, kept a quarter of an hour so coming back from Mail lands on the code step, not the start. */
const PENDING_KEY = 'badumching:signin'
const PENDING_FOR = 15 * 60_000

function pendingEmail(): string {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return ''
    const { email, at } = JSON.parse(raw) as { email?: unknown; at?: unknown }
    return typeof email === 'string' && typeof at === 'number' && Date.now() - at < PENDING_FOR ? email : ''
  } catch {
    return ''
  }
}

function rememberPending(email: string) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ email, at: Date.now() }))
  } catch {
    // Storage full or blocked: the step is simply not remembered.
  }
}

function forgetPending() {
  try {
    localStorage.removeItem(PENDING_KEY)
  } catch {
    // Nothing to forget.
  }
}

const isCode = (s: string) => /^\d{6}$/.test(s.replace(/[\s-]/g, ''))
const isLinkOrHandoff = (s: string) => /^bdc1:|https?:\/\//.test(s.trim())
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * Signing in, in two steps: an email, then the six-digit code it brings. Lives inline in the
 * settings drawer (compact) and in the Sync panel. The code checks itself as soon as it is in; a
 * pasted link, or the code a browser tab hands to the installed app, goes straight in too.
 */
export function SignInForm({ onDone, onCancel, compact = false }: { onDone: () => void; onCancel: () => void; compact?: boolean }) {
  const notify = useStore((s) => s.notify)
  const [address, setAddress] = useState(() => pendingEmail())
  const [step, setStep] = useState<'email' | 'code'>(() => (pendingEmail() ? 'code' : 'email'))
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [resent, setResent] = useState(false)
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const busy = useRef(false)
  // Inside the installed app the email's link cannot land here, so the code is the way in.
  const standalone = isStandalone()
  const touch = onTouchScreen()

  const send = async (again = false) => {
    const to = address.trim()
    if (!to) return
    setSending(true)
    setSendError(null)
    try {
      await signIn(to)
      rememberPending(to)
      setCode('')
      setVerifyError(null)
      setResent(again)
      setStep('code')
    } catch (e) {
      setSendError(message(e))
    } finally {
      setSending(false)
    }
  }

  const verify = async (input: string) => {
    const v = input.trim()
    if (!v || busy.current) return
    busy.current = true
    setVerifying(true)
    setVerifyError(null)
    try {
      await signInWithEmailToken(address.trim(), v)
      forgetPending()
      notify(`Signed in as ${address.trim()}`)
      onDone()
    } catch (e) {
      setVerifyError(message(e))
    } finally {
      busy.current = false
      setVerifying(false)
    }
  }

  // Six digits, or a pasted link or handoff, go straight in: no second tap.
  const onCode = (v: string) => {
    setCode(v)
    setVerifyError(null)
    if (isCode(v) || isLinkOrHandoff(v)) void verify(v)
  }

  const pasteCode = async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim()
      if (t) onCode(t)
      else codeRef.current?.focus()
    } catch {
      // Reading was declined: the field is right there for a long-press paste.
      codeRef.current?.focus()
    }
  }

  useEffect(() => {
    if (step === 'code') codeRef.current?.focus()
  }, [step])

  const actions = compact ? 'signin-actions' : 'modal-actions'

  if (step === 'email') {
    return (
      <div className="signin-form">
        <div className="field">
          <label>Email</label>
          <input
            className="text-field"
            type="email"
            autoFocus
            autoComplete="email"
            value={address}
            placeholder="you@example.com"
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (isEnter(e) && address.trim()) void send()
            }}
          />
          <p className="field-help">
            {compact
              ? 'A six-digit code by email, no password.'
              : `You’ll get a six-digit code by email, no password.${standalone ? ' In the app the code is the way in; a link would open the browser instead.' : ''} Whatever is on this device now becomes the synced copy if the account is new.`}
          </p>
          {sendError && <p className="field-help error">{sendError}</p>}
        </div>
        <div className={actions}>
          <button className="ghost-btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="primary-btn" disabled={!address.trim() || sending} onClick={() => void send()}>
            {sending ? 'Sending…' : 'Send code'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="signin-form">
      <div className="field">
        <label>Enter the code</label>
        <p className="field-help">
          Sent to <strong>{address.trim()}</strong>.{' '}
          <button
            className="text-btn"
            onClick={() => {
              forgetPending()
              setStep('email')
            }}
          >
            Not you?
          </button>
        </p>
        <div className="code-row">
          <input
            ref={codeRef}
            className="text-field code-field"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={code}
            placeholder="000000"
            aria-label="Six-digit code, or the pasted link"
            disabled={verifying}
            onChange={(e) => onCode(e.target.value)}
            onKeyDown={(e) => {
              if (isEnter(e) && code.trim()) void verify(code)
            }}
          />
          {touch && (
            <button className="ghost-btn" onClick={() => void pasteCode()} disabled={verifying}>
              Paste
            </button>
          )}
        </div>
        {verifyError && <p className="field-help error">{verifyError}</p>}
        <p className="field-help">
          {verifying ? 'Checking…' : compact ? 'It checks itself once it is in.' : 'Checking the code happens as soon as it is in.'}{' '}
          {resent ? (
            'A fresh one is on its way.'
          ) : (
            <>
              Nothing arrived?{' '}
              <button className="text-btn" disabled={sending} onClick={() => void send(true)}>
                {sending ? 'Sending…' : 'Send another'}
              </button>
            </>
          )}
        </p>
        {!compact && (
          <p className="field-help">
            Email with a link instead of a code? Long-press it, choose <strong>Copy Link</strong>, and paste it here.
            {standalone
              ? ' Tapping it opens the browser, which then offers a code to paste here instead.'
              : ' Opening it signs you in here as well.'}
          </p>
        )}
      </div>
      <div className={actions}>
        <button className="ghost-btn" onClick={onCancel}>
          {compact ? 'Cancel' : 'Close'}
        </button>
        <button className="primary-btn" disabled={!code.trim() || verifying} onClick={() => void verify(code)}>
          {verifying ? 'Signing in…' : 'Sign in'}
        </button>
      </div>
    </div>
  )
}

/** The Sync panel: signing in when signed out; otherwise the account, its backups, and the way out. */
export function AccountSettings({ onClose }: { onClose: () => void }) {
  const { status, email, error, syncedAt, pending, live } = useSync()
  const [backups, setBackups] = useState<Backup[]>(() => listBackups())
  const [restored, setRestored] = useState<number | null>(null)
  const [syncing, setSyncing] = useState(false)
  const phoneBrowser = !isStandalone() && onTouchScreen()
  const where = isStandalone() ? 'the installed app' : 'the browser'

  const forceSync = async () => {
    setSyncing(true)
    try {
      await syncNow()
    } finally {
      setSyncing(false)
    }
  }

  return (
    <Modal label="Sync" onClose={onClose}>
      <div className="modal">
        <h2>Sync</h2>
        <p className="modal-sub">
          Sign in to keep this planner the same on every device. It lives in your own Supabase project.
        </p>

        {status === 'unconfigured' && (
          <div className="field">
            <label>Not set up yet</label>
            <p className="field-help">
              Copy <code>.env.example</code> to <code>.env.local</code>, fill in your project’s URL and
              publishable key, and run <code>supabase/schema.sql</code> in the SQL editor. Restart the dev
              server afterwards.
            </p>
          </div>
        )}

        {status === 'signed-out' && <SignInForm onDone={onClose} onCancel={onClose} />}

        {status !== 'unconfigured' && status !== 'signed-out' && (
          <div className="field">
            <label>Signed in</label>
            <p className="field-help">
              <strong>{email}</strong>
              <br />
              {status === 'syncing' && 'Syncing…'}
              {status === 'synced' && `Synced ${since(syncedAt)}`}
              {status === 'error' && `Sync failed: ${error}`}
              {pending && status !== 'syncing' && (
                <>
                  <br />
                  Changes made here are waiting to go up; they are kept on this device until they do.
                </>
              )}
            </p>
            {/* What this device knows about itself, for when two devices disagree. */}
            <dl className="sync-details">
              <dt>Live updates</dt>
              <dd>{live ? 'connected' : 'off, checking every 30 s'}</dd>
              <dt>Waiting to go up</dt>
              <dd>{pending ? 'yes' : 'no'}</dd>
              <dt>Running in</dt>
              <dd>{where}</dd>
              <dt>Build</dt>
              <dd>{buildLabel()}</dd>
            </dl>
            <button className="ghost-btn" disabled={syncing || status === 'syncing'} onClick={() => void forceSync()}>
              {syncing || status === 'syncing' ? 'Syncing…' : 'Sync now'}
            </button>
            {phoneBrowser && (
              <>
                <p className="field-help">
                  Using badumching from your Home Screen? The app keeps its own sign-in, so hand this one over to it.
                </p>
                <button
                  className="ghost-btn"
                  onClick={() => {
                    offerHandoff()
                    onClose()
                  }}
                >
                  Hand this sign-in to the app
                </button>
              </>
            )}
          </div>
        )}

        {backups.length > 0 && (
          <div className="field">
            <label>Backups on this device</label>
            <p className="field-help">
              Kept automatically before another device’s changes are merged into what was here. Restoring makes
              that copy the live one everywhere.
            </p>
            <div className="backup-list">
              {backups.map((b) => (
                <div key={b.at} className="backup-row">
                  <span>
                    {new Date(b.at).toLocaleString()} · {contentCount(b.data)} items
                  </span>
                  <button
                    className="ghost-btn"
                    onClick={() => {
                      restoreBackup(b)
                      setRestored(b.at)
                      setBackups(listBackups())
                    }}
                  >
                    {restored === b.at ? 'Restored' : 'Restore'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {status !== 'signed-out' && (
          <div className="modal-actions">
            {status !== 'unconfigured' && (
              <button
                className="ghost-btn danger"
                onClick={() => {
                  void signOut()
                  onClose()
                }}
              >
                Sign out
              </button>
            )}
            <button className="ghost-btn" onClick={onClose}>
              Close
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
