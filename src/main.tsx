import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { storage } from './storage'
import { migrate, rolloverIfNeeded } from './week'
import { defaultData, useStore } from './store'
import { startSync } from './sync'

declare global {
  interface Window {
    /** Set once React has mounted, so the fallback in index.html stands down. */
    __appStarted?: boolean
    /** The fallback in index.html: paints a message into the page instead of leaving it blank. */
    __fail?: (message: string) => void
  }
}

const describe = (e: unknown) => (e instanceof Error ? (e.stack ?? e.message) : String(e))

/** What a crash inside React shows instead of a blank page. Styled inline in case the stylesheet is the problem. */
function Failure({ error }: { error: unknown }) {
  return (
    <div style={{ font: '15px/1.5 system-ui, sans-serif', padding: '48px 24px', minHeight: '100vh', boxSizing: 'border-box' }}>
      <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>badumching hit a snag</h1>
      <p style={{ margin: '0 0 16px' }}>Your planner is still on this device. Reload to carry on, or send this message along:</p>
      <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', font: '12px/1.5 ui-monospace, monospace', padding: 12, borderRadius: 8, background: 'rgba(0,0,0,0.05)' }}>
        {describe(error)}
      </pre>
      <p>
        <button onClick={() => location.reload()} style={{ font: 'inherit', padding: '8px 16px', borderRadius: 8 }}>
          Reload
        </button>
      </p>
    </div>
  )
}

class Boundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown }
  static getDerivedStateFromError(error: unknown) {
    return { error }
  }
  render() {
    return this.state.error ? <Failure error={this.state.error} /> : this.props.children
  }
}

/** Removes the service worker and caches an earlier build (the PWA) left on this device, so nothing stale is served from here on. */
async function retirePWA() {
  try {
    if ('serviceWorker' in navigator) {
      for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister()
    }
    if ('caches' in window) {
      for (const key of await caches.keys()) await caches.delete(key)
    }
  } catch {
    // A browser without these, or storage that refuses: the app runs regardless.
  }
}

// Load saved data, upgrade its shape if needed, and run the weekly rollover
// (archive last week, carry unfinished items into Notes) before first render.
async function boot() {
  const stored = await storage.load()
  const data = rolloverIfNeeded(migrate(stored ?? defaultData()))
  useStore.setState({ data })
  void storage.save(data)
  // With Supabase configured and a signed-in user, keep this document in sync from here on.
  startSync()
  // Our agent loop, reachable from the browser console while developing (see src/ai/devConsole.ts).
  if (import.meta.env.DEV) void import('./ai/devConsole')

  // The app used to be a PWA. A device that still carries its service worker would keep serving the build
  // it precached, so any registration left behind is removed and its caches emptied. public/sw.js does the
  // same from the worker's side for installs that never get as far as loading this code.
  void retirePWA()

  const root = document.getElementById('root')!
  root.replaceChildren()
  window.__appStarted = true
  createRoot(root).render(
    <StrictMode>
      <Boundary>
        <App />
      </Boundary>
    </StrictMode>,
  )
}

boot().catch((e: unknown) => {
  console.error(e)
  window.__fail?.(describe(e))
})
