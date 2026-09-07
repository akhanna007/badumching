import { create } from 'zustand'
import type { RealtimeChannel, Session } from '@supabase/supabase-js'
import type { AppData } from './types'
import { supabase } from './supabase'
import { useStore } from './store'
import { migrate, rolloverIfNeeded } from './week'
import { migrateCovers, withoutEmbeddedImages } from './covers'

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
/** localStorage ring of this device's documents from just before sync replaced them (newest first). */
export const BACKUPS_KEY = 'badumching:backups'
const MAX_BACKUPS = 3
/** Set once a device has synced with an account; until then the cloud copy is the truth. */
const joinedKey = (uid: string) => `badumching:synced:${uid}`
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

/** How much the user has actually written: blocks on the week, archived weeks, page items, journal text. */
export function contentCount(d: AppData): number {
  const week = Object.values(d.week.days).reduce((n, blocks) => n + blocks.length, 0)
  const lists = d.lists.reduce(
    (n, l) =>
      n +
      l.items.length +
      (l.entries?.reduce((m, e) => m + e.blocks.filter((b) => b.text.trim()).length, 0) ?? 0),
    0,
  )
  return week + d.archive.length + lists
}

export interface Backup {
  at: number
  data: AppData
}

export function listBackups(): Backup[] {
  try {
    return JSON.parse(localStorage.getItem(BACKUPS_KEY) ?? '[]') as Backup[]
  } catch {
    return []
  }
}

/** Keep a copy of a document before sync replaces it. Embedded covers and photos are left out to fit in storage. */
function saveBackup(data: AppData) {
  if (contentCount(data) === 0) return
  const settings = { ...data.settings }
  if (settings.cover?.startsWith('data:')) delete settings.cover
  const slim = withoutEmbeddedImages({ ...data, settings })
  const next = [{ at: Date.now(), data: slim }, ...listBackups()].slice(0, MAX_BACKUPS)
  try {
    localStorage.setItem(BACKUPS_KEY, JSON.stringify(next))
  } catch {
    // Storage full: better to skip the backup than to block the sync.
  }
}

/** Bring a backup back as the live document; it then syncs like any other edit. */
export function restoreBackup(backup: Backup) {
  saveBackup(useStore.getState().data)
  useStore.getState().replaceData({ ...backup.data, updatedAt: Date.now() })
}

/** Whether the cloud copy held real content the last time we saw it. */
let remoteHadContent = false

function fail(message: string) {
  useSync.setState({ status: 'error', error: message })
}

async function push(): Promise<void> {
  if (!supabase || !userId) return
  clearTimeout(pushTimer)
  pushTimer = undefined
  let data = useStore.getState().data
  // An empty planner never replaces a cloud copy that has work in it.
  if (contentCount(data) === 0 && remoteHadContent) {
    return fail('Not replacing your synced planner with an empty one. Restore a backup, or add something first.')
  }
  useSync.setState({ status: 'syncing' })

  // Uploaded covers travel as hosted images, not as base64 inside the document.
  let coverProblem: string | null = null
  try {
    const hosted = await migrateCovers(data)
    if (hosted) {
      applyingRemote = true
      try {
        useStore.getState().replaceData(hosted)
      } finally {
        applyingRemote = false
      }
      data = hosted
    }
  } catch (e) {
    coverProblem = e instanceof Error ? e.message : String(e)
  }

  const { error } = await supabase
    .from(TABLE)
    .upsert({ user_id: userId, data: forRemote(data), updated_at: new Date().toISOString() })
  if (error) return fail(error.message)
  remoteHadContent = contentCount(data) > 0
  if (coverProblem) {
    return fail(`Synced, but the cover is still embedded in the document. ${coverProblem}. Run supabase/storage.sql once and it will upload on the next change.`)
  }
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
  const joined = localStorage.getItem(joinedKey(userId)) === '1'
  remoteHadContent = !!remote && contentCount(remote) > 0
  const localHasContent = contentCount(local) > 0

  if (!remote) {
    // First device on this account seeds the cloud copy.
    await push()
  } else if (!joined) {
    // First sign-in on this device: the cloud copy is the truth, whatever this device's clock says.
    // What was here is kept as a backup. Only when the cloud is empty and this device isn't does local win.
    if (localHasContent) saveBackup(local)
    if (remoteHadContent || !localHasContent) applyRemote(remote)
    else await push()
  } else if (!remoteHadContent && localHasContent) {
    // A device already in sync never takes an emptied cloud copy over real work; it puts the work back.
    await push()
  } else if (stamp(remote) > stamp(local)) {
    saveBackup(local)
    applyRemote(remote)
  } else if (stamp(local) > stamp(remote)) {
    await push()
  }
  localStorage.setItem(joinedKey(userId), '1')
  if (useSync.getState().status !== 'error') useSync.setState({ status: 'synced', syncedAt: Date.now() })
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
        const local = useStore.getState().data
        // Another device emptied the cloud copy while this one has work: put the work back.
        if (contentCount(remote) === 0 && contentCount(local) > 0) {
          void push()
          return
        }
        remoteHadContent = contentCount(remote) > 0
        // Our own saves come back too; they carry the stamp we already have.
        if (stamp(remote) > stamp(local)) {
          saveBackup(local)
          applyRemote(remote)
        }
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
