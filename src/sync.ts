import { create } from 'zustand'
import type { RealtimeChannel, Session } from '@supabase/supabase-js'
import type { AppData } from './types'
import { supabase } from './supabase'
import { useStore } from './store'
import { migrate, rolloverIfNeeded } from './week'

/**
 * Keeps the planner document in sync with Supabase for a signed-in user.
 *
 * The model is deliberately simple: one JSON document per user, newest `updatedAt`
 * wins. localStorage stays the source on this device (the app works offline and
 * signed out exactly as before); every local change is pushed after a short pause,
 * and Realtime brings other devices' saves back here.
 */

export type SyncStatus = 'unconfigured' | 'signed-out' | 'syncing' | 'synced' | 'error'

interface SyncState {
  status: SyncStatus
  email: string | null
  error: string | null
  /** When the last push or pull finished (ms since epoch). */
  syncedAt: number | null
}

export const useSync = create<SyncState>(() => ({
  status: supabase ? 'signed-out' : 'unconfigured',
  email: null,
  error: null,
  syncedAt: null,
}))

const TABLE = 'planners'
/** localStorage slot holding this device's document from just before a sign-in replaced it. */
export const BACKUP_KEY = 'badumching:data:before-sync'
/** How long after the last edit to push (ms). Typing produces many edits; one upload is plenty. */
const PUSH_DELAY = 800

let userId: string | null = null
let pushTimer: number | undefined
let channel: RealtimeChannel | null = null
/** True while a remote document is being applied, so the store listener doesn't push it straight back. */
let applyingRemote = false

/** The document as stored remotely: API keys the user pasted stay on this device. */
function forRemote(data: AppData): AppData {
  const settings = { ...data.settings }
  delete settings.anthropicKey
  delete settings.unsplashKey
  return { ...data, settings }
}

/** A remote document with this device's local-only keys put back. */
function withLocalOnly(remote: AppData, local: AppData): AppData {
  const settings = { ...remote.settings }
  if (local.settings.anthropicKey) settings.anthropicKey = local.settings.anthropicKey
  if (local.settings.unsplashKey) settings.unsplashKey = local.settings.unsplashKey
  return { ...remote, settings }
}

const stamp = (d: AppData) => d.updatedAt ?? 0

function fail(message: string) {
  useSync.setState({ status: 'error', error: message })
}

async function push(): Promise<void> {
  if (!supabase || !userId) return
  clearTimeout(pushTimer)
  pushTimer = undefined
  const data = useStore.getState().data
  useSync.setState({ status: 'syncing' })
  const { error } = await supabase
    .from(TABLE)
    .upsert({ user_id: userId, data: forRemote(data), updated_at: new Date().toISOString() })
  if (error) return fail(error.message)
  useSync.setState({ status: 'synced', syncedAt: Date.now(), error: null })
}

function schedulePush() {
  clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => void push(), PUSH_DELAY)
}

/** Take a remote document as our own; a rollover it triggers is a local change, so it pushes. */
function applyRemote(remote: AppData) {
  const local = useStore.getState().data
  const merged = migrate(withLocalOnly(remote, local))
  const rolled = rolloverIfNeeded(merged)
  applyingRemote = true
  try {
    useStore.getState().replaceData(rolled)
  } finally {
    applyingRemote = false
  }
  if (rolled !== merged) schedulePush()
}

async function pull(): Promise<void> {
  if (!supabase || !userId) return
  useSync.setState({ status: 'syncing', error: null })
  const { data: row, error } = await supabase
    .from(TABLE)
    .select('data')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return fail(error.message)
  const remote = (row?.data ?? null) as AppData | null
  const local = useStore.getState().data
  if (remote && stamp(remote) > stamp(local)) {
    // Signing in replaces whatever this device had. Keep that copy so a wrong-order sign-in is recoverable.
    localStorage.setItem(BACKUP_KEY, JSON.stringify(local))
    applyRemote(remote)
  } else if (!remote || stamp(local) > stamp(remote)) return push()
  useSync.setState({ status: 'synced', syncedAt: Date.now() })
}

function listen() {
  if (!supabase || !userId) return
  channel = supabase
    .channel(`planner-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${userId}` },
      (payload) => {
        const remote = (payload.new as { data?: AppData } | undefined)?.data
        if (!remote) return
        // Our own saves come back too; they carry the stamp we already have.
        if (stamp(remote) > stamp(useStore.getState().data)) applyRemote(remote)
      },
    )
    .subscribe()
}

function teardown() {
  clearTimeout(pushTimer)
  pushTimer = undefined
  if (channel) {
    void supabase?.removeChannel(channel)
    channel = null
  }
}

async function onSession(session: Session | null) {
  const uid = session?.user.id ?? null
  if (uid === userId) {
    if (uid) useSync.setState({ email: session?.user.email ?? null })
    return
  }
  teardown()
  userId = uid
  if (!uid) {
    useSync.setState({ status: 'signed-out', email: null, error: null, syncedAt: null })
    return
  }
  useSync.setState({ email: session?.user.email ?? null })
  await pull()
  listen()
}

/** Call once at startup. Does nothing until Supabase is configured. */
export function startSync() {
  if (!supabase) return

  // The initial session arrives through the same listener (INITIAL_SESSION).
  // Work is deferred a tick, as supabase-js asks, so the callback never blocks the auth client.
  supabase.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => void onSession(session), 0)
  })

  useStore.subscribe((s, prev) => {
    if (s.data === prev.data || applyingRemote || !userId) return
    schedulePush()
  })

  // Leaving the tab with an edit still waiting: push it now rather than lose the window.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && pushTimer !== undefined) void push()
  })
}

/** Email a magic sign-in link; resolves once the email is sent. */
export async function signIn(email: string): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured')
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin },
  })
  if (error) throw error
}

/** Sign out on this device; the local copy of the planner stays. */
export async function signOut(): Promise<void> {
  await supabase?.auth.signOut()
}
