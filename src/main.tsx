import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { storage } from './storage'
import { migrate, rolloverIfNeeded } from './week'
import { defaultData, useStore } from './store'
import { startSync } from './sync'
import { registerSW } from 'virtual:pwa-register'

// Load saved data, upgrade its shape if needed, and run the weekly rollover
// (archive last week, carry unfinished items into Notes) before first render.
const stored = await storage.load()
const data = rolloverIfNeeded(migrate(stored ?? defaultData()))
useStore.setState({ data })
void storage.save(data)
// With Supabase configured and a signed-in user, keep this document in sync from here on.
startSync()

// Offline and installable. A new build waits until the reload is taken, so nothing changes under a session.
const updateSW = registerSW({
  onNeedRefresh() {
    useStore.getState().notify('A new version is ready', { label: 'Reload', run: () => void updateSW(true) })
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
