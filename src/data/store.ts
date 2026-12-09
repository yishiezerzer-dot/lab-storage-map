import { create } from 'zustand'
import { api } from './api'
import { prefs, readCache, writeCache } from './cache'
import { changedIds, idsOf, opsToReach, pick, type HistoryEntry } from './history'
import { applyOp, OpError, type Op } from './ops'
import { emptySnapshot, type Snapshot } from './types'

export type Status = 'loading' | 'online' | 'offline' | 'error'
export type Toast = { text: string; tone: 'info' | 'error' } | null
export type FocusRequest = { kind: 'unit' | 'section' | 'overview'; id?: string; nonce: number }

interface State {
  db: Snapshot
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

  load: () => Promise<void>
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
  submitAuth: (who: string, passcode: string) => void
  cancelAuth: () => void
}

let authResolver: ((ok: boolean) => void) | null = null
const undoStack: HistoryEntry[] = []
const redoStack: HistoryEntry[] = []
const HISTORY_LIMIT = 100
let toastTimer: ReturnType<typeof setTimeout> | undefined
let nonce = 0

export const useStore = create<State>()((set, get) => ({
  db: readCache() ?? emptySnapshot(),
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

  async load() {
    if (get().saving > 0) return // a save is in flight; its response carries fresh data
    try {
      const db = await api.fetchAll()
      if (get().saving > 0) return
      set({ db, status: 'online' })
      writeCache(db)
      dropStaleSelection()
    } catch {
      const hasData = get().db.rooms.length > 0
      set({ status: hasData ? 'offline' : 'error' })
    }
  },

  async mutate(op, opts = {}) {
    const { status, showToast } = get()
    if (status !== 'online') {
      showToast('Offline: changes are disabled until the Sheet is reachable again.', 'error')
      return false
    }
    if (!(await ensureAuth())) return false

    const before = get().db
    let optimistic: Snapshot
    try {
      // Optimistic: show the change at once, then replace it with what the Sheet returns.
      optimistic = applyOp(before, op, prefs.who, new Date().toISOString()).db
      set({ db: optimistic })
    } catch (e) {
      showToast(e instanceof OpError ? e.message : 'Could not apply that change', 'error')
      return false
    }

    set((s) => ({ saving: s.saving + 1 }))
    try {
      const res = await api.mutate({ passcode: prefs.passcode, who: prefs.who, op })
      if (res.ok) {
        set({ db: res.data })
        writeCache(res.data)
        if (opts.history !== false && op.type !== 'loadStarter') remember(before, optimistic, res.data)
        return true
      }
      if (res.error === 'bad_passcode') {
        prefs.passcode = ''
        set({ db: before })
        showToast('Wrong lab passcode. Try again.', 'error')
      } else if (res.error === 'conflict') {
        set({ db: res.data ?? before })
        showToast('Someone else changed this a moment ago. Showing the latest version.', 'error')
      } else {
        set({ db: res.data ?? before })
        showToast(res.message, 'error')
      }
      return false
    } catch {
      set({ db: before })
      showToast('Could not reach the Sheet. Nothing was saved.', 'error')
      return false
    } finally {
      set((s) => ({ saving: s.saving - 1 }))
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

  submitAuth(who, passcode) {
    prefs.who = who.trim()
    prefs.passcode = passcode.trim()
    set({ authOpen: false })
    authResolver?.(true)
    authResolver = null
  },

  cancelAuth() {
    set({ authOpen: false })
    authResolver?.(false)
    authResolver = null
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

function ensureAuth(): Promise<boolean> {
  if (prefs.passcode && prefs.who) return Promise.resolve(true)
  authResolver?.(false)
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

/** Initial load, then refresh every 30 s while visible and whenever the tab regains focus. */
export function startSync() {
  const { load } = useStore.getState()
  void load()
  const refresh = () => {
    if (document.visibilityState === 'visible') void load()
  }
  const timer = setInterval(refresh, 30_000)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    clearInterval(timer)
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', refresh)
  }
}

export const isMockApi = api.isMock
