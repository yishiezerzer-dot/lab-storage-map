import { create } from 'zustand'
import { backend, type Feed } from './backend'
import { changedIds, idsOf, opsToReach, pick, type HistoryEntry } from './history'
import { applyOp, OpError, type Op } from './ops'
import { emptySnapshot, type ActivityEntry, type Actor, type Snapshot } from './types'

export type Status = 'loading' | 'online' | 'offline' | 'error'
export type Toast = { text: string; tone: 'info' | 'error' } | null
export type FocusRequest = { kind: 'unit' | 'section' | 'overview'; id?: string; nonce: number }

interface State {
  db: Snapshot
  /** Change feed, newest first (public lines plus the signed-in person's private ones). */
  activity: ActivityEntry[]
  /** Who is signed in (null = signed out: read-only). */
  user: Actor | null
  status: Status
  saving: number
  toast: Toast
  selectedUnitId: string | null
  selectedSectionId: string | null
  hoveredUnitId: string | null
  editMode: boolean
  /** Edit mode sub-tool: room shapes (handles shown, cabinets not clickable). */
  roomTool: boolean
  focus: FocusRequest | null
  authOpen: boolean
  /** Sizes of the undo and redo stacks (the stacks themselves live outside the state). */
  undoCount: number
  redoCount: number
  shortcutsOpen: boolean

  /** history: false = not an undoable step (undo/redo themselves). */
  mutate: (op: Op, opts?: { history?: boolean }) => Promise<boolean>
  undo: () => Promise<void>
  redo: () => Promise<void>
  setShortcutsOpen: (open: boolean) => void
  select: (unitId: string | null, sectionId?: string | null, fly?: boolean) => void
  setHover: (unitId: string | null) => void
  setEditMode: (on: boolean) => void
  setRoomTool: (on: boolean) => void
  flyTo: (kind: FocusRequest['kind'], id?: string) => void
  showToast: (text: string, tone?: 'info' | 'error') => void
  /** Test sign-in of the stand-in backend (Google sign-in replaces it when Firebase is connected). */
  submitAuth: (name: string, email: string) => void
  cancelAuth: () => void
  signOut: () => void
}

let authResolver: ((user: Actor | null) => void) | null = null
let pendingFeed: Feed | null = null
const USER_KEY = 'lsm-user'

function readUser(): Actor | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as Actor) : null
  } catch {
    return null
  }
}
const undoStack: HistoryEntry[] = []
const redoStack: HistoryEntry[] = []
const HISTORY_LIMIT = 100
let toastTimer: ReturnType<typeof setTimeout> | undefined
let nonce = 0

export const useStore = create<State>()((set, get) => ({
  db: emptySnapshot(),
  activity: [],
  user: readUser(),
  status: 'loading',
  saving: 0,
  toast: null,
  selectedUnitId: null,
  selectedSectionId: null,
  hoveredUnitId: null,
  editMode: false,
  roomTool: false,
  focus: null,
  authOpen: false,
  undoCount: 0,
  redoCount: 0,
  shortcutsOpen: false,

  async mutate(op, opts = {}) {
    const { status, showToast } = get()
    if (status !== 'online') {
      showToast('Offline: changes are disabled until the connection is back.', 'error')
      return false
    }
    const user = await ensureUser()
    if (!user) return false

    const before = get().db
    let optimistic: Snapshot
    try {
      // Optimistic: show the change at once, then replace it with what was saved.
      optimistic = applyOp(before, op, user, new Date().toISOString()).db
    } catch (e) {
      showToast(e instanceof OpError ? e.message : 'Could not apply that change', 'error')
      return false
    }
    set((s) => ({ db: optimistic, saving: s.saving + 1 }))
    try {
      const saved = await backend.commit(op, user, before)
      set({ db: saved })
      if (opts.history !== false && op.type !== 'loadStarter') remember(before, optimistic, saved)
      return true
    } catch (e) {
      set({ db: before })
      if (e instanceof OpError && e.code === 'conflict') {
        showToast('Someone else changed this a moment ago. Showing the latest version.', 'error')
      } else if (e instanceof OpError) {
        showToast(e.message, 'error')
      } else {
        console.error(e)
        showToast('Could not save. Nothing was changed.', 'error')
      }
      return false
    } finally {
      set((s) => ({ saving: s.saving - 1 }))
      if (get().saving === 0 && pendingFeed) applyFeed(pendingFeed)
      dropStaleSelection()
    }
  },

  async undo() {
    await travel(undoStack, redoStack, 'before', 'Nothing to undo')
  },

  async redo() {
    await travel(redoStack, undoStack, 'after', 'Nothing to redo')
  },

  setShortcutsOpen(open) {
    set({ shortcutsOpen: open })
  },

  select(unitId, sectionId = null, fly = true) {
    set({ selectedUnitId: unitId, selectedSectionId: sectionId })
    if (fly && unitId) get().flyTo(sectionId ? 'section' : 'unit', sectionId ?? unitId)
  },

  setHover(unitId) {
    if (get().hoveredUnitId !== unitId) set({ hoveredUnitId: unitId })
  },

  setEditMode(on) {
    set({ editMode: on, roomTool: false })
  },

  setRoomTool(on) {
    set(on ? { roomTool: true, selectedUnitId: null, selectedSectionId: null, hoveredUnitId: null } : { roomTool: false })
  },

  flyTo(kind, id) {
    set({ focus: { kind, id, nonce: ++nonce } })
  },

  showToast(text, tone = 'info') {
    clearTimeout(toastTimer)
    set({ toast: { text, tone } })
    toastTimer = setTimeout(() => set({ toast: null }), 4500)
  },

  submitAuth(name, email) {
    const user = { uid: 'standin:' + email.trim().toLowerCase(), name: name.trim() }
    localStorage.setItem(USER_KEY, JSON.stringify(user))
    set({ user, authOpen: false })
    authResolver?.(user)
    authResolver = null
  },

  cancelAuth() {
    set({ authOpen: false })
    authResolver?.(null)
    authResolver = null
  },

  signOut() {
    localStorage.removeItem(USER_KEY)
    undoStack.length = 0
    redoStack.length = 0
    set({ user: null, undoCount: 0, redoCount: 0 })
  },
}))

/** Records a successful change as an undo step. */
function remember(before: Snapshot, optimistic: Snapshot, saved: Snapshot) {
  const ids = changedIds(before, optimistic)
  if (!Object.values(ids).some((l) => l.length)) return
  undoStack.push({ before: pick(before, ids), after: pick(saved, ids) })
  if (undoStack.length > HISTORY_LIMIT) undoStack.shift()
  redoStack.length = 0
  useStore.setState({ undoCount: undoStack.length, redoCount: 0 })
}

/** Undo (from = undo stack, side = 'before') or redo (from = redo stack, side = 'after'). */
async function travel(from: HistoryEntry[], to: HistoryEntry[], side: 'before' | 'after', empty: string) {
  const { db, mutate, showToast, editMode, select } = useStore.getState()
  const entry = from.pop()
  if (!entry) {
    showToast(empty)
    return
  }
  const sync = () => useStore.setState({ undoCount: undoStack.length, redoCount: redoStack.length })
  const target = entry[side]
  const ops = opsToReach(db, target)
  if (ops.length && !(await mutate({ type: 'batch', ops }, { history: false }))) {
    sync()
    return
  }
  // Keep the rows as saved now, so the opposite step finds them at their current versions.
  const ids = idsOf(target)
  const now = useStore.getState().db
  to.push({ ...entry, [side]: pick(now, ids) })
  sync()
  // Select the cabinet the step brought back or changed, so it's easy to see what happened.
  const unitId = Object.keys(target.units).find((id) => target.units[id] && now.units.some((u) => u.id === id))
  if (editMode && unitId) select(unitId, null, false)
}

function ensureUser(): Promise<Actor | null> {
  const { user } = useStore.getState()
  if (user) return Promise.resolve(user)
  authResolver?.(null)
  useStore.setState({ authOpen: true })
  return new Promise((resolve) => (authResolver = resolve))
}

function dropStaleSelection() {
  const { db, selectedUnitId, selectedSectionId } = useStore.getState()
  if (selectedUnitId && !db.units.some((u) => u.id === selectedUnitId)) {
    useStore.setState({ selectedUnitId: null, selectedSectionId: null })
  } else if (selectedSectionId && !db.sections.some((s) => s.id === selectedSectionId)) {
    useStore.setState({ selectedSectionId: null })
  }
}

// While the data comes only from the local cache, wait this long for the server before saying "offline".
const SERVER_GRACE_MS = 4000
let subscribedAt = 0
let lastFeed: Feed | null = null

function applyFeed(feed: Feed) {
  pendingFeed = null
  lastFeed = feed
  const waiting = feed.fromCache && Date.now() - subscribedAt < SERVER_GRACE_MS
  useStore.setState({
    db: feed.db,
    activity: feed.activity,
    status: !feed.fromCache ? 'online' : waiting ? 'loading' : 'offline',
  })
  dropStaleSelection()
}

function onFeed(feed: Feed) {
  // A save is in flight: its result is shown already; take the server's view once it is done.
  if (useStore.getState().saving > 0) pendingFeed = feed
  else applyFeed(feed)
}

function onError(error: Error) {
  console.error(error)
  const hasData = useStore.getState().db.rooms.length > 0
  useStore.setState({ status: hasData ? 'offline' : 'error' })
}

/** Live updates of what the signed-in person may see; restarted when someone signs in or out. */
export function startSync() {
  let stop = () => {}
  const start = () => {
    stop()
    subscribedAt = Date.now()
    lastFeed = null
    useStore.setState({ status: 'loading' })
    stop = backend.subscribe(useStore.getState().user?.uid ?? null, onFeed, onError)
  }
  start()
  const offUser = useStore.subscribe((s, prev) => {
    if (s.user?.uid !== prev.user?.uid) start()
  })
  // Re-judge "loading" vs "offline" once the grace period is over.
  const timer = setInterval(() => {
    if (lastFeed && useStore.getState().status === 'loading' && useStore.getState().saving === 0) applyFeed(lastFeed)
  }, 1000)
  return () => {
    stop()
    offUser()
    clearInterval(timer)
  }
}

export const isStandIn = backend.kind === 'standin'
