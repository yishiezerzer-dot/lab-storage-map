// Where the data lives. Firestore once the lab's Firebase project is connected (config.ts),
// until then an in-browser stand-in that stores the same documents in localStorage.
import { FIREBASE_CONFIG } from '@/config'
import { fromDocs, runOp, touchedPaths, visiblePaths, type DocData, type Docs, type Tx } from './bundles'
import { newId, OpError, type ActivityDraft, type Op } from './ops'
import type { ActivityEntry, Actor, Snapshot } from './types'

/** Everything one person may see, as it is now. */
export interface Feed {
  db: Snapshot
  /** Newest first: the public feed plus this person's private one. */
  activity: ActivityEntry[]
  /** True while the data comes from the local cache only (offline, or the server hasn't answered yet). */
  fromCache: boolean
}

export interface Backend {
  readonly kind: 'firebase' | 'standin'
  /** Live updates of what `uid` (null = signed out) may see. Returns a function that stops them. */
  subscribe(uid: string | null, onFeed: (feed: Feed) => void, onError: (error: Error) => void): () => void
  /** Saves `op` atomically against the latest stored data and returns the snapshot after it.
   *  Throws OpError when the op is refused (conflict, not_found…), other errors when the save failed. */
  commit(op: Op, actor: Actor, local: Snapshot): Promise<Snapshot>
}

/** Runs a transaction function with a retry when the op touches more documents than first guessed. */
export async function commitWith(
  transaction: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>,
  op: Op,
  actor: Actor,
  local: Snapshot,
): Promise<Snapshot> {
  const now = new Date().toISOString()
  let paths = touchedPaths(local, op, actor, now)
  for (let attempt = 0; attempt < 4; attempt++) {
    const result = await transaction((tx) => runOp(tx, op, actor, local, now, paths))
    if (result.ok) return result.db
    paths = result.retry
  }
  throw new OpError('server', 'The change kept touching new data; try again')
}

export const sortActivity = (list: ActivityEntry[]) => [...list].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))

// ---- In-browser stand-in ----

const STANDIN_KEY = 'lsm-standin-v1'
const PUBLIC_ACTIVITY_LIMIT = 200

interface StandInData {
  docs: Record<string, DocData>
  activity: ActivityEntry[]
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

/** Same documents and visibility as Firestore, kept in localStorage (or in memory for tests). */
export function standInBackend(storage: Storage | null = globalThis.localStorage ?? null, latencyMs = 150): Backend {
  let memory: StandInData = { docs: {}, activity: [] }
  const listeners = new Set<() => void>()
  const load = (): StandInData => {
    const raw = storage?.getItem(STANDIN_KEY)
    return raw ? (JSON.parse(raw) as StandInData) : structuredClone(memory)
  }
  const save = (data: StandInData) => {
    memory = data
    storage?.setItem(STANDIN_KEY, JSON.stringify(data))
    for (const l of listeners) l()
  }
  const wait = () => new Promise((r) => setTimeout(r, latencyMs))
  // Changes made in another tab of this browser.
  globalThis.addEventListener?.('storage', (e) => {
    if ((e as StorageEvent).key === STANDIN_KEY) for (const l of listeners) l()
  })

  return {
    kind: 'standin',
    subscribe(uid, onFeed) {
      const emit = () => {
        const data = load()
        const docs: Docs = new Map(visiblePaths(Object.keys(data.docs), uid).map((p) => [p, data.docs[p]]))
        const mine = uid ? ((data.docs['private/' + uid]?.activity as ActivityEntry[] | undefined) ?? []) : []
        onFeed({ db: fromDocs(docs), activity: sortActivity([...data.activity, ...mine]), fromCache: false })
      }
      listeners.add(emit)
      setTimeout(emit, latencyMs)
      return () => listeners.delete(emit)
    },
    async commit(op, actor, local) {
      await wait()
      return commitWith(
        async (fn) => {
          const data = load()
          const added: ActivityDraft[] = []
          const tx: Tx = {
            get: async (path) => (data.docs[path] ? structuredClone(data.docs[path]) : null),
            set: (path, value) => void (data.docs[path] = structuredClone(value)),
            delete: (path) => void delete data.docs[path],
            addActivity: (entry) => void added.push(entry),
          }
          // Like the security rules: nobody writes someone else's private document.
          const realSet = tx.set
          tx.set = (path, value) => {
            if (path.startsWith('private/') && path !== 'private/' + actor.uid) throw new OpError('not_allowed', "That is someone else's private item")
            realSet(path, value)
          }
          const result = await fn(tx)
          if ((result as { ok?: boolean }).ok) {
            data.activity = [...added.map((a) => ({ ...a, id: newId('act') })).reverse(), ...data.activity].slice(0, PUBLIC_ACTIVITY_LIMIT)
            save(data)
          }
          return result
        },
        op,
        actor,
        local,
      )
    },
  }
}

// ---- Firestore (loaded only when configured, so the stand-in build stays small) ----

function lazyFirestore(): Backend {
  const mod = import('./firestore')
  return {
    kind: 'firebase',
    subscribe(uid, onFeed, onError) {
      let stop: (() => void) | null = null
      let stopped = false
      mod.then(
        (m) => {
          if (!stopped) stop = m.subscribe(uid, onFeed, onError)
        },
        (e) => onError(e instanceof Error ? e : new Error(String(e))),
      )
      return () => {
        stopped = true
        stop?.()
      }
    },
    async commit(op, actor, local) {
      return (await mod).commit(op, actor, local)
    },
  }
}

export const backend: Backend = FIREBASE_CONFIG ? lazyFirestore() : standInBackend()
