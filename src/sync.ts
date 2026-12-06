import { create } from 'zustand'
import type { RealtimeChannel, Session } from '@supabase/supabase-js'
import type { AppData } from './types'
import { openedFromSignInLink, supabase } from './supabase'
import { storage } from './storage'
import { useStore } from './store'
import { migrate, rolloverIfNeeded } from './week'
import { carryImages, isDataUrl, migrateCovers, slimEmbedded, withoutEmbeddedImages } from './covers'
import { deepEqual, mergeDocs } from './merge'

/**
 * Keeps the planner document in sync with Supabase for a signed-in user.
 *
 * One JSON document per user. localStorage stays the source on this device (the app works
 * offline and signed out exactly as before). Every local change is pushed after a short pause,
 * and other devices' saves come back through Realtime, a cheap periodic check, and whenever
 * the window is looked at again.
 *
 * Nothing is ever replaced wholesale: this device remembers the copy it last synced (`base`),
 * and a push only lands if the cloud still holds that copy. If another device wrote first, its
 * document and this one are merged block by block against the base (see merge.ts) and the
 * merged result is pushed instead. Realtime events for a document over 1 MiB arrive without
 * the document, so they trigger a fetch rather than being dropped.
 */

export type SyncStatus = 'unconfigured' | 'signed-out' | 'syncing' | 'synced' | 'error'

interface SyncState {
  status: SyncStatus
  email: string | null
  error: string | null
  /** When the last push or pull finished (ms since epoch). */
  syncedAt: number | null
  /** True while this device holds changes the cloud copy doesn't have yet. */
  pending: boolean
  /**
   * True in a phone's browser that a sign-in link just signed in: the Home Screen app keeps its own
   * storage, so the app offers to hand the sign-in over (see HandoffSheet).
   */
  handoff: boolean
  /** True while the Realtime channel is up, so other devices' saves arrive at once rather than at the next check. */
  live: boolean
}

export const useSync = create<SyncState>(() => ({
  status: supabase ? 'signed-out' : 'unconfigured',
  email: null,
  error: null,
  syncedAt: null,
  pending: false,
  handoff: false,
  live: false,
}))

/** A full pull and reconcile right now, whatever the last check said: the button in the Sync panel. */
export function syncNow(): Promise<void> {
  lastCheck = 0
  return run(doPull)
}

/** Running as an installed app (from the Home Screen or a desktop dock) rather than in a browser tab. */
export const isStandalone = (): boolean =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)

/** A touch screen as the main pointer: a phone or a tablet, where links from Mail open the browser, never the app. */
export const onTouchScreen = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches

/** Whether this page should offer to hand its sign-in to the installed app; made once, then stood down. */
let handoffOffered = false

const TABLE = 'planners'
/** localStorage ring of this device's documents from just before a merge changed them (newest first). */
export const BACKUPS_KEY = 'badumching:backups'
const MAX_BACKUPS = 3
/** Set once a device has synced with an account; until then the cloud copy is the truth. */
const joinedKey = (uid: string) => `badumching:synced:${uid}`
/** IndexedDB key of the document this device last knew the cloud to hold. */
const baseKey = (uid: string) => `base:${uid}`
/** How long after the last edit to push (ms). Typing produces many edits; one upload is plenty. */
const PUSH_DELAY = 800
/** How often an open window asks whether the cloud copy moved on. A tiny request; Realtime is the fast path. */
const CHECK_EVERY = 30_000
const RETRY_MIN = 5_000
const RETRY_MAX = 60_000
/** Conflict rounds one push goes through before giving the other device a moment. */
const MAX_ROUNDS = 5

let userId: string | null = null
let channel: RealtimeChannel | null = null
let pushTimer: number | undefined
let retryTimer: number | undefined
let retryDelay = RETRY_MIN
let rebuildTimer: number | undefined
let rebuildDelay = RETRY_MIN
let lastCheck = 0
/** True while a document from elsewhere is being applied, so the store listener doesn't push it straight back. */
let applyingRemote = false
/** The document as the cloud last had it, as far as this device knows. Merges are measured against it. */
let base: AppData | null = null
/** Cloud steps run one after another, so a pull never lands in the middle of a push. */
let queue: Promise<void> = Promise.resolve()

/* ---------- a little IndexedDB, for the base document (too big for localStorage) ---------- */

const DB_NAME = 'badumching-sync'
const DB_STORE = 'kv'
let db: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return db
}

async function kvGet<T>(key: string): Promise<T | null> {
  try {
    const d = await openDb()
    return await new Promise<T | null>((resolve, reject) => {
      const req = d.transaction(DB_STORE).objectStore(DB_STORE).get(key)
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return null
  }
}

async function kvSet(key: string, value: unknown): Promise<void> {
  try {
    const d = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = d.transaction(DB_STORE, 'readwrite')
      tx.objectStore(DB_STORE).put(value, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Without IndexedDB the base lives in memory only; the next start reconciles by union instead.
  }
}

/* ---------- documents ---------- */

/** The document as stored remotely: API keys the user pasted stay on this device. */
function forRemote(data: AppData): AppData {
  const settings = { ...data.settings }
  delete settings.anthropicKey
  delete settings.unsplashKey
  delete settings.geminiKey
  return { ...data, settings }
}

/** A remote document with this device's local-only keys put back. */
function withLocalOnly(remote: AppData, local: AppData): AppData {
  const settings = { ...remote.settings }
  if (local.settings.anthropicKey) settings.anthropicKey = local.settings.anthropicKey
  if (local.settings.unsplashKey) settings.unsplashKey = local.settings.unsplashKey
  if (local.settings.geminiKey) settings.geminiKey = local.settings.geminiKey
  return { ...remote, settings }
}

const stamp = (d: AppData) => d.updatedAt ?? 0

/** The stamp for a document that supersedes `over`, even when that device's clock ran ahead. */
const after = (over: AppData) => Math.max(Date.now(), stamp(over) + 1)

/** Whether two documents say the same thing, stamps and device-only keys aside. */
function sameContent(a: AppData, b: AppData): boolean {
  const norm = (d: AppData) => {
    const { updatedAt: _s, ...rest } = forRemote(d)
    void _s
    return rest
  }
  return deepEqual(norm(a), norm(b))
}

const isDoc = (x: unknown): x is AppData =>
  typeof x === 'object' && x !== null && 'week' in x && 'lists' in x && 'archive' in x

/** How much the user has actually written: blocks on the week, archived weeks, page items, journal text. */
export function contentCount(d: AppData): number {
  const week = Object.values(d.week.days).reduce((n, blocks) => n + blocks.length, 0)
  const lists = d.lists.reduce(
    (n, l) =>
      n +
      l.items.length +
      (l.entries?.reduce((m, e) => m + e.blocks.filter((b) => b.text.trim()).length, 0) ?? 0) +
      (l.checkins?.reduce((m, c) => m + Object.values(c.answers).filter((a) => a.trim()).length, 0) ?? 0),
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

/** Keep a copy of a document before sync changes it. Embedded covers and photos are left out to fit in storage. */
function saveBackup(data: AppData) {
  if (contentCount(data) === 0) return
  const settings = { ...data.settings }
  if (isDataUrl(settings.cover)) delete settings.cover
  const lists = data.lists.map((l) => {
    if (!isDataUrl(l.cover)) return l
    const { cover: _c, ...rest } = l
    void _c
    return rest
  })
  const slim = withoutEmbeddedImages({ ...data, settings, lists })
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

/* ---------- state ---------- */

const hasLocalChanges = () => base !== null && stamp(useStore.getState().data) !== stamp(base)

function refreshPending() {
  const pending = hasLocalChanges()
  if (useSync.getState().pending !== pending) useSync.setState({ pending })
}

function setBase(doc: AppData | null) {
  base = doc
  if (userId) void kvSet(baseKey(userId), doc)
  refreshPending()
}

function fail(message: string) {
  useSync.setState({ status: 'error', error: message })
  refreshPending()
}

/** A step that couldn't reach the cloud: say so, and try again after a growing pause. */
function failLater(message: string) {
  fail(navigator.onLine === false ? 'Offline. Changes stay on this device until the connection is back.' : message)
  clearTimeout(retryTimer)
  retryTimer = window.setTimeout(() => void run(doCheck), retryDelay)
  retryDelay = Math.min(retryDelay * 2, RETRY_MAX)
}

function settle(problem?: string | null) {
  retryDelay = RETRY_MIN
  clearTimeout(retryTimer)
  retryTimer = undefined
  if (problem) fail(problem)
  else useSync.setState({ status: 'synced', syncedAt: Date.now(), error: null })
  refreshPending()
}

function run(step: () => Promise<void>): Promise<void> {
  const next = queue
    .then(step)
    .catch((e: unknown) => failLater(e instanceof Error ? e.message : String(e)))
  queue = next
  return next
}

/** Make `doc` this device's document. A rollover it needs on top is a local change, so it pushes. */
function apply(doc: AppData) {
  const local = useStore.getState().data
  const next = migrate(withLocalOnly(doc, local))
  const rolled = rolloverIfNeeded(next)
  applyingRemote = true
  try {
    useStore.getState().replaceData(rolled === next ? next : { ...rolled, updatedAt: after(next) })
  } finally {
    applyingRemote = false
  }
  refreshPending()
}

/** Adopt a cloud document that says what this one already says: only the stamp moves, and undo history stays. */
function adopt(remote: AppData) {
  const data = { ...useStore.getState().data, updatedAt: remote.updatedAt }
  applyingRemote = true
  try {
    useStore.setState({ data })
  } finally {
    applyingRemote = false
  }
  void storage.save(data).catch(() => {})
  refreshPending()
}

/**
 * Take in a cloud document that differs from the one this device last synced. With no local
 * changes since then, the cloud copy is simply taken. Otherwise the two are merged against the
 * last synced copy; the merged result becomes the local document and, being newer than the
 * cloud, is pushed by the caller.
 */
function reconcile(remote: AppData) {
  const local = useStore.getState().data
  if (sameContent(local, remote)) {
    adopt(remote)
    setBase(remote)
    return
  }
  const untouched = base !== null && stamp(local) === stamp(base)
  // An empty planner never deletes anything: it takes the cloud copy instead.
  if (untouched || (contentCount(local) === 0 && contentCount(remote) > 0)) {
    apply(remote)
    setBase(remote)
    return
  }
  saveBackup(local)
  const merged = mergeDocs(base, local, remote)
  setBase(remote)
  apply(sameContent(merged, remote) ? remote : { ...merged, updatedAt: after(remote) })
}

/* ---------- cloud steps (always through `run`) ---------- */

async function fetchRemote(): Promise<{ remote: AppData | null; error: string | null }> {
  if (!supabase || !userId) return { remote: null, error: null }
  const { data: row, error } = await supabase.from(TABLE).select('data').eq('user_id', userId).maybeSingle()
  if (error) return { remote: null, error: error.message }
  const remote = (row as { data?: AppData } | null)?.data ?? null
  return { remote: remote && isDoc(remote) ? remote : null, error: null }
}

/** Uploaded covers and photos travel as hosted images, not as base64 inside the document. */
async function hosted(data: AppData): Promise<{ data: AppData; problem: string | null }> {
  try {
    // Pictures are brought within budget first, so what gets hosted is the light copy.
    const slim = await slimEmbedded(data)
    const moved = await migrateCovers(slim ?? data)
    const next = moved ?? slim
    // Slimming and uploading take seconds, and the planner may have been edited meanwhile. What goes
    // up is the document as it stands now, never the one this started from.
    const current = useStore.getState().data
    if (!next) return { data: current, problem: null }
    if (current === data) {
      applyingRemote = true
      try {
        useStore.getState().replaceData(next)
      } finally {
        applyingRemote = false
      }
      return { data: next, problem: null }
    }
    // Edited since: keep those edits (and their undo history) and bring only the finished pictures across.
    const carried = carryImages(data, next, current)
    if (carried !== current) {
      applyingRemote = true
      try {
        useStore.getState().houseKeep(carried)
      } finally {
        applyingRemote = false
      }
    }
    return { data: carried, problem: null }
  } catch (e) {
    return { data: useStore.getState().data, problem: e instanceof Error ? e.message : String(e) }
  }
}

const coverNote = (problem: string | null) =>
  problem &&
  `Synced, but the cover is still embedded in the document. ${problem}. Run supabase/storage.sql once and it will upload on the next change.`

async function doPush(round = 0): Promise<void> {
  if (!supabase || !userId) return
  clearTimeout(pushTimer)
  pushTimer = undefined
  // Never synced here since merging arrived: find out what the cloud has before writing anything.
  if (base === null) return doPull()
  if (stamp(useStore.getState().data) === stamp(base)) return settle()
  if (contentCount(useStore.getState().data) === 0 && contentCount(base) > 0) {
    return fail('Not replacing your synced planner with an empty one. Restore a backup, or add something first.')
  }
  useSync.setState({ status: 'syncing' })
  const { data, problem } = await hosted(useStore.getState().data)

  // Only the version this device last saw gets replaced. If another device wrote since, its
  // work is merged in first and the push goes round again.
  const row = { user_id: userId, data: forRemote(data), updated_at: new Date().toISOString() }
  const filter = supabase.from(TABLE).update(row).eq('user_id', userId)
  const { data: rows, error } = await (base.updatedAt == null
    ? filter.is('data->>updatedAt', null)
    : filter.eq('data->>updatedAt', String(base.updatedAt))
  ).select('user_id')
  if (error) return failLater(error.message)
  if (!rows?.length) {
    const { remote, error: fetchError } = await fetchRemote()
    if (fetchError) return failLater(fetchError)
    if (!remote) return doInsert(data)
    reconcile(remote)
    if (!hasLocalChanges()) return settle(coverNote(problem))
    if (round >= MAX_ROUNDS) return failLater('Another device kept saving; trying again shortly.')
    return doPush(round + 1)
  }
  setBase(data)
  settle(coverNote(problem))
}

/** The first document on an account. If another device got there first, start from its copy. */
async function doInsert(local: AppData): Promise<void> {
  if (!supabase || !userId) return
  useSync.setState({ status: 'syncing' })
  const { data, problem } = await hosted(local)
  const { error } = await supabase
    .from(TABLE)
    .insert({ user_id: userId, data: forRemote(data), updated_at: new Date().toISOString() })
  if (error?.code === '23505') {
    const { remote, error: fetchError } = await fetchRemote()
    if (fetchError) return failLater(fetchError)
    if (remote) {
      reconcile(remote)
      if (hasLocalChanges()) return doPush()
    }
    return settle()
  }
  if (error) return failLater(error.message)
  setBase(data)
  settle(coverNote(problem))
}

async function doPull(): Promise<void> {
  if (!supabase || !userId) return
  const uid = userId
  useSync.setState({ status: 'syncing', error: null })
  const { remote, error } = await fetchRemote()
  if (error) return failLater(error)
  const local = useStore.getState().data
  const joined = localStorage.getItem(joinedKey(uid)) === '1'
  if (!remote) {
    // Nothing in the cloud yet: this device seeds it.
    await doInsert(local)
  } else if (!joined) {
    // First sign-in on this device: the cloud copy is the truth, whatever this device's clock says.
    // What was here is kept as a backup, and only fills a cloud copy that is empty.
    const localHas = contentCount(local) > 0
    if (localHas) saveBackup(local)
    setBase(remote)
    if (contentCount(remote) > 0 || !localHas) apply(remote)
    else await doPush()
  } else {
    reconcile(remote)
    if (hasLocalChanges()) await doPush()
  }
  localStorage.setItem(joinedKey(uid), '1')
  if (useSync.getState().status !== 'error') settle()
}

/** A cheap look at the cloud copy's stamp; a full pull only when it moved on. */
async function doCheck(): Promise<void> {
  if (!supabase || !userId) return
  if (base === null) return doPull()
  const { data: row, error } = await supabase
    .from(TABLE)
    .select('data->>updatedAt')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return failLater(error.message)
  const cloud = (row as { updatedAt?: string | null } | null)?.updatedAt
  const moved = !row || (cloud == null ? base.updatedAt != null : Number(cloud) !== stamp(base))
  if (moved) return doPull()
  if (hasLocalChanges()) return doPush()
  settle()
}

function schedulePush() {
  clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => void run(() => doPush()), PUSH_DELAY)
}

/* ---------- Realtime ---------- */

function listen() {
  if (!supabase || !userId) return
  const uid = userId
  const ch = supabase
    .channel(`planner-${uid}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${uid}` },
      (payload) => {
        if (channel !== ch) return
        const remote = (payload.new as { data?: AppData } | undefined)?.data
        // Rows over 1 MiB arrive without their columns (Realtime's limit): go and look instead.
        if (!remote || !isDoc(remote)) {
          void run(doPull)
          return
        }
        // Our own saves come back too, carrying the stamp we already hold.
        if (base && stamp(remote) === stamp(base)) return
        void run(async () => {
          if (channel !== ch || (base && stamp(remote) === stamp(base))) return
          reconcile(remote)
          if (hasLocalChanges()) await doPush()
          else settle()
        })
      },
    )
  channel = ch
  ch.subscribe((status) => {
    if (channel !== ch) return
    if (status === 'SUBSCRIBED') {
      clearTimeout(rebuildTimer)
      rebuildTimer = undefined
      rebuildDelay = RETRY_MIN
      useSync.setState({ live: true })
      // Catch up on anything that happened while the channel was down.
      void run(doCheck)
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      useSync.setState({ live: false })
      // supabase-js rejoins on its own after a dropped connection; a channel that stays dead is rebuilt.
      if (rebuildTimer !== undefined) return
      rebuildTimer = window.setTimeout(() => {
        rebuildTimer = undefined
        if (channel !== ch) return
        channel = null
        void supabase?.removeChannel(ch)
        listen()
      }, rebuildDelay)
      rebuildDelay = Math.min(rebuildDelay * 2, RETRY_MAX)
    }
  })
}

function teardown() {
  clearTimeout(pushTimer)
  pushTimer = undefined
  clearTimeout(retryTimer)
  retryTimer = undefined
  clearTimeout(rebuildTimer)
  rebuildTimer = undefined
  const ch = channel
  channel = null
  if (ch) void supabase?.removeChannel(ch)
  useSync.setState({ live: false })
}

/* ---------- session ---------- */

async function onSession(session: Session | null) {
  const uid = session?.user.id ?? null
  if (uid === userId) {
    if (uid) useSync.setState({ email: session?.user.email ?? null })
    return
  }
  teardown()
  userId = uid
  base = null
  if (!uid) {
    useSync.setState({ status: 'signed-out', email: null, error: null, syncedAt: null, pending: false })
    return
  }
  useSync.setState({ email: session?.user.email ?? null })
  // A link tapped on a phone lands in the browser, not the Home Screen app: offer to carry the sign-in over.
  if (openedFromSignInLink && !handoffOffered && !isStandalone() && onTouchScreen()) {
    handoffOffered = true
    useSync.setState({ handoff: true })
  }
  await run(async () => {
    if (userId !== uid) return
    const saved = await kvGet<unknown>(baseKey(uid))
    if (userId !== uid) return
    base = isDoc(saved) ? saved : null
    await doPull()
  })
  if (userId === uid) listen()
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
    refreshPending()
    schedulePush()
  })

  const check = () => {
    if (!userId || Date.now() - lastCheck < 5_000) return
    lastCheck = Date.now()
    void run(doCheck)
  }
  // Leaving the window with an edit waiting: push now rather than lose the moment. Coming back: look for news.
  document.addEventListener('visibilitychange', () => {
    if (!userId) return
    if (document.hidden) {
      if (pushTimer !== undefined || hasLocalChanges()) void run(() => doPush())
    } else check()
  })
  window.addEventListener('focus', check)
  window.addEventListener('online', () => {
    lastCheck = 0
    check()
  })
  // A window left open for days still hears about other devices, even when Realtime has gone quiet.
  window.setInterval(() => {
    if (!document.hidden) check()
  }, CHECK_EVERY)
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

/** What a signed-in browser tab hands to the installed app: its refresh token behind a marker the parser knows. */
const HANDOFF_PREFIX = 'bdc1:'

/**
 * What the user pasted or typed from the sign-in email: the link itself (its `token` query
 * parameter is the token hash the link would have verified), a code, when the Supabase
 * "Magic Link" template includes {{ .Token }}, or the handoff a signed-in browser tab copied
 * for the app. Null when it is none of those.
 */
export function parseEmailToken(input: string): { tokenHash: string; type: string } | { code: string } | { refreshToken: string } | null {
  const text = input.trim()
  if (!text) return null
  if (text.startsWith(HANDOFF_PREFIX)) {
    const refreshToken = text.slice(HANDOFF_PREFIX.length).trim()
    return refreshToken ? { refreshToken } : null
  }
  const link = /https?:\/\/\S+/.exec(text)?.[0]
  if (link) {
    let url: URL
    try {
      url = new URL(link)
    } catch {
      return null
    }
    const tokenHash = url.searchParams.get('token') ?? url.searchParams.get('token_hash')
    if (!tokenHash) return null
    const kind = url.searchParams.get('type')
    return { tokenHash, type: kind === 'email' || kind === 'signup' || kind === 'recovery' ? kind : 'magiclink' }
  }
  const code = text.replace(/[\s-]/g, '')
  return /^\d{4,10}$/.test(code) ? { code } : null
}

/**
 * Sign in with what the email carried, brought here by hand: the link (long-press it in Mail,
 * Copy Link, paste it) or the code. This is the way in when the link can't open inside the app,
 * such as the app on an iPhone's home screen, whose storage is separate from Safari's. A link
 * works once, so it has to be copied rather than opened.
 */
export async function signInWithEmailToken(email: string, input: string): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured')
  const parsed = parseEmailToken(input)
  if (!parsed) throw new Error('Type the code from the email, or paste the whole sign-in link, or the code the browser copied for the app.')
  if ('refreshToken' in parsed) {
    // The browser tab let go of this session when it copied the code; from here on it lives in the app.
    const { error } = await supabase.auth.refreshSession({ refresh_token: parsed.refreshToken })
    if (error) throw new Error(`${error.message}. A handoff works once: copy a fresh one from the signed-in browser tab, or send a new link.`)
    return
  }
  const { error } =
    'code' in parsed
      ? await supabase.auth.verifyOtp({ email, token: parsed.code, type: 'email' })
      : await supabase.auth.verifyOtp({ token_hash: parsed.tokenHash, type: parsed.type })
  if (error) {
    if (!/expired|invalid/i.test(error.message)) throw new Error(error.message)
    throw new Error(
      'code' in parsed
        ? 'That code did not work. Codes last a few minutes: check the digits, or send another.'
        : `${error.message}. A link only works once: if it was opened in the browser already, send a new one and copy that instead.`,
    )
  }
}

/**
 * The code a signed-in browser tab hands to the installed app, to paste under Sign in there.
 * It is this session's refresh token behind a marker, so the app can tell it from a link or a code.
 */
export async function handoffCode(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session ? HANDOFF_PREFIX + data.session.refresh_token : null
}

/**
 * Lets this tab go of its session without ending it anywhere else, once the handoff is copied.
 * Supabase rotates refresh tokens: if this tab kept its copy and refreshed with it later, the whole
 * session family, the app's included, would be revoked for reuse. Signing out locally avoids that.
 */
export async function releaseSession(): Promise<void> {
  await supabase?.auth.signOut({ scope: 'local' })
}

/** The browser tab offers the handoff once; this takes the offer down. A signed-in tab can ask again from Sync. */
export const dismissHandoff = () => useSync.setState({ handoff: false })

/** Offer the handoff again from a signed-in browser tab, for someone who installed the app after signing in here. */
export const offerHandoff = () => useSync.setState({ handoff: true })

/** Sign out on this device; the local copy of the planner stays. */
export async function signOut(): Promise<void> {
  await supabase?.auth.signOut()
}
