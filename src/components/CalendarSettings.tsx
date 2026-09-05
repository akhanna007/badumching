import { useState } from 'react'
import type { CalendarProvider } from '../types'
import { useStore } from '../store'
import { clearCalendarTokens, importWeekMeetings } from '../calendar'

const HELP: Record<CalendarProvider, string> = {
  google:
    'In Google Cloud Console: create an OAuth Client ID (type “Web application”), add this app’s URL ' +
    'as an authorized JavaScript origin, and enable the Google Calendar API. Paste the client ID here.',
  outlook:
    'In the Azure Portal: register an app, add a Single-page application platform with this app’s URL ' +
    'as the redirect URI, and grant delegated Calendars.Read permission. Paste the Application (client) ID here.',
}

export function CalendarSettings({ onClose }: { onClose: () => void }) {
  const cfg = useStore((s) => s.data.settings.calendar)
  const setCalendarConfig = useStore((s) => s.setCalendarConfig)
  const setCalendarStatus = useStore((s) => s.setCalendarStatus)
  const [provider, setProvider] = useState<CalendarProvider>(cfg?.provider ?? 'google')
  const [clientId, setClientId] = useState(cfg?.clientId ?? '')

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h2>Calendar sync</h2>
        <p className="modal-sub">
          Each Monday, this week’s meetings are imported as to-dos on their day.
        </p>

        <div className="field">
          <label>Provider</label>
          <div className="theme-seg">
            <button
              className={provider === 'google' ? 'active' : ''}
              onClick={() => setProvider('google')}
            >
              Google
            </button>
            <button
              className={provider === 'outlook' ? 'active' : ''}
              onClick={() => setProvider('outlook')}
            >
              Outlook
            </button>
          </div>
        </div>

        <div className="field">
          <label>OAuth client ID</label>
          <input
            className="text-field"
            value={clientId}
            placeholder={provider === 'google' ? '….apps.googleusercontent.com' : 'xxxxxxxx-xxxx-…'}
            onChange={(e) => setClientId(e.target.value)}
          />
          <p className="field-help">
            {HELP[provider]} The current URL is <code>{window.location.origin}</code>.
          </p>
        </div>

        <div className="modal-actions">
          {cfg && (
            <button
              className="ghost-btn danger"
              onClick={() => {
                clearCalendarTokens()
                setCalendarConfig(undefined)
                setCalendarStatus(null)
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
            disabled={!clientId.trim()}
            onClick={() => {
              setCalendarConfig({ provider, clientId: clientId.trim() })
              onClose()
              void importWeekMeetings(true)
            }}
          >
            Connect &amp; import
          </button>
        </div>
      </div>
    </div>
  )
}
