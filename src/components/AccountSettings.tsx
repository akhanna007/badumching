import { useState } from 'react'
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
  useSync,
  type Backup,
} from '../sync'

function since(ms: number | null): string {
  if (!ms) return ''
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 10) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`
}

/** Sign in with a magic link to keep the planner in sync through Supabase. */
export function AccountSettings({ onClose }: { onClose: () => void }) {
  const { status, email, error, syncedAt, pending } = useSync()
  const [address, setAddress] = useState('')
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const [backups, setBackups] = useState<Backup[]>(() => listBackups())
  const [restored, setRestored] = useState<number | null>(null)
  // Inside the installed app the email's link cannot land here, so the code is the way in.
  const standalone = isStandalone()
  const phoneBrowser = !standalone && onTouchScreen()

  const send = async () => {
    setSending(true)
    setSendError(null)
    try {
      await signIn(address.trim())
      setSent(true)
    } catch (e) {
      setSendError(e instanceof Error ? e.message : String(e))
    } finally {
      setSending(false)
    }
  }

  const verify = async () => {
    setVerifying(true)
    setVerifyError(null)
    try {
      await signInWithEmailToken(address.trim(), code)
    } catch (e) {
      setVerifyError(e instanceof Error ? e.message : String(e))
    } finally {
      setVerifying(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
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

        {status === 'signed-out' && !sent && (
          <div className="field">
            <label>Email</label>
            <input
              className="text-field"
              type="email"
              autoFocus
              value={address}
              placeholder="you@example.com"
              onChange={(e) => setAddress(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && address.trim()) void send()
              }}
            />
            <p className="field-help">
              {standalone
                ? 'You’ll get an email with a code to type here, no password. Whatever is on this device now becomes the synced copy if the account is new.'
                : 'You’ll get a link that signs you in, no password. Whatever is on this device now becomes the synced copy if the account is new.'}
            </p>
            {sendError && <p className="field-help error">{sendError}</p>}
          </div>
        )}

        {status === 'signed-out' && sent && (
          <div className="field">
            <label>{standalone ? 'Type the code from the email' : 'Check your email'}</label>
            {standalone ? (
              <>
                <p className="field-help">
                  An email is on its way to <strong>{address.trim()}</strong>. Type its code below. Tapping the link in
                  the email opens the browser instead of this app; if that happens, the browser offers a code to copy,
                  and that pastes here too.
                </p>
                <p className="field-help">
                  Email with a link only? Long-press the link, choose <strong>Copy Link</strong>, and paste it here. A
                  link works once, so copy it rather than tapping it.
                </p>
              </>
            ) : (
              <p className="field-help">
                A sign-in link is on its way to <strong>{address.trim()}</strong>. Opening it brings you straight back
                here, signed in. Or type the code from the email below.
              </p>
            )}
            <input
              className="text-field"
              autoComplete="one-time-code"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={code}
              placeholder={standalone ? 'Code, or the pasted link' : 'Code from the email'}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && code.trim()) void verify()
              }}
            />
            {verifyError && <p className="field-help error">{verifyError}</p>}
          </div>
        )}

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

        <div className="modal-actions">
          {status !== 'unconfigured' && status !== 'signed-out' && (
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
            {status === 'signed-out' && !sent ? 'Cancel' : 'Close'}
          </button>
          {status === 'signed-out' && !sent && (
            <button className="primary-btn" disabled={!address.trim() || sending} onClick={() => void send()}>
              {sending ? 'Sending…' : 'Send sign-in link'}
            </button>
          )}
          {status === 'signed-out' && sent && (
            <button className="primary-btn" disabled={!code.trim() || verifying} onClick={() => void verify()}>
              {verifying ? 'Signing in…' : 'Sign in'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
