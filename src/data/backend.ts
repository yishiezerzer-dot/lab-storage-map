// Where the data lives. Firestore once the lab's Firebase project is connected (config.ts),
// until then an in-browser stand-in that stores the same documents in localStorage and follows
// the same rules as firestore.rules.
import { FIREBASE_CONFIG } from '@/config'
import { fromDocs, runOp, touchedPaths, visiblePaths, type DocData, type Docs, type Tx } from './bundles'
import { newId, OpError, type ActivityDraft, type Op } from './ops'
import { memberChangeProblem, normalizeEmail, opProblem, type Member, type Role, type Session } from './permissions'
import type { ActivityEntry, Actor, Snapshot } from './types'

/** Everything one person may see, as it is now. */
export interface Feed {
  db: Snapshot
  /** Newest first: the public feed plus this person's private one. */
  activity: ActivityEntry[]
  /** True while the data comes from the local cache only (offline, or the server hasn't answered yet). */
  fromCache: boolean
}

type Stop = () => void
type OnError = (error: Error) => void

export interface Backend {
  readonly kind: 'firebase' | 'standin'
  /** Live updates of what `uid` (null = signed out) may see. */
  subscribe(uid: string | null, onFeed: (feed: Feed) => void, onError: OnError): Stop
  /** Saves `op` atomically against the latest stored data and returns the snapshot after it.
   *  Throws OpError when the op is refused (conflict, not_allowed…), other errors when the save failed. */
  commit(op: Op, actor: Session, local: Snapshot): Promise<Snapshot>

  /** Who is signed in (null = nobody). Called at once with the current state. */
  watchSession(onSession: (session: Session | null) => void): Stop
  /** Firebase: Google sign-in popup. Stand-in: test sign-in with the name and email given. */
  signIn(test?: { name: string; email: string }): Promise<void>
  signOut(): Promise<void>
  /** The signed-in person's role; null = not on the members list. */
  watchRole(email: string, onRole: (role: Role | null) => void, onError: OnError): Stop
  /** The whole members list (admins only). */
  watchMembers(onMembers: (members: Member[]) => void, onError: OnError): Stop
  saveMember(member: Member, by: Session): Promise<void>
  removeMember(email: string, by: Session): Promise<void>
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
const SESSION_KEY = 'lsm-user'
const PUBLIC_ACTIVITY_LIMIT = 200

interface StandInData {
  docs: Record<string, DocData>
  activity: ActivityEntry[]
  members?: Record<string, Member>
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Same documents, visibility and rules as Firestore, kept in localStorage (or in memory for tests). */
export function standInBackend(storage: Storage | null = globalThis.localStorage ?? null, latencyMs = 150): Backend {
  let memory: StandInData = { docs: {}, activity: [], members: {} }
  let memorySession: Session | null = null
  const listeners = new Set<() => void>()
  const load = (): StandInData => {
    const raw = storage?.getItem(STANDIN_KEY)
    const data = raw ? (JSON.parse(raw) as StandInData) : structuredClone(memory)
    return { ...data, members: data.members ?? {} }
  }
  const save = (data: StandInData) => {
    memory = data
    storage?.setItem(STANDIN_KEY, JSON.stringify(data))
    for (const l of listeners) l()
  }
  const readSession = (): Session | null => {
    if (!storage) return memorySession
    try {
      const s = JSON.parse(storage.getItem(SESSION_KEY) ?? 'null') as Session | null
      return s?.email ? s : null // a sign-in saved by an older version of the app has no email
    } catch {
      return null
    }
  }
  const writeSession = (s: Session | null) => {
    memorySession = s
    if (s) storage?.setItem(SESSION_KEY, JSON.stringify(s))
    else storage?.removeItem(SESSION_KEY)
    for (const l of listeners) l()
  }
  const roleOf = (email: string) => load().members![normalizeEmail(email)]?.role ?? null
  const wait = () => new Promise((r) => setTimeout(r, latencyMs))
  /** A listener that re-runs on every change (this tab or another tab of this browser). */
  const watch = (emit: () => void): Stop => {
    listeners.add(emit)
    const t = setTimeout(emit, latencyMs)
    return () => {
      clearTimeout(t)
      listeners.delete(emit)
    }
  }
  globalThis.addEventListener?.('storage', (e) => {
    const key = (e as StorageEvent).key
    if (key === STANDIN_KEY || key === SESSION_KEY) for (const l of listeners) l()
  })
  const requireAdmin = (by: Session) => {
    if (roleOf(by.email) !== 'admin') throw new OpError('not_allowed', 'Only an admin can change the members list.')
  }

  return {
    kind: 'standin',
    subscribe(uid, onFeed) {
      return watch(() => {
        const data = load()
        const docs: Docs = new Map(visiblePaths(Object.keys(data.docs), uid).map((p) => [p, data.docs[p]]))
        const mine = uid ? ((data.docs['private/' + uid]?.activity as ActivityEntry[] | undefined) ?? []) : []
        onFeed({ db: fromDocs(docs), activity: sortActivity([...data.activity, ...mine]), fromCache: false })
      })
    },
    async commit(op, actor, local) {
      await wait()
      const problem = opProblem(roleOf(actor.email), op)
      if (problem) throw new OpError('not_allowed', problem)
      return commitWith(
        async (fn) => {
          const data = load()
          const added: ActivityDraft[] = []
          const tx: Tx = {
            get: async (path) => (data.docs[path] ? structuredClone(data.docs[path]) : null),
            set: (path, value) => {
              // Like the security rules: nobody writes someone else's private document.
              if (path.startsWith('private/') && path !== 'private/' + actor.uid) {
                throw new OpError('not_allowed', "That is someone else's private item.")
              }
              data.docs[path] = structuredClone(value)
            },
            delete: (path) => void delete data.docs[path],
            addActivity: (entry) => void added.push(entry),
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

    watchSession(onSession) {
      let last: string | undefined
      const emit = () => {
        const s = readSession()
        const key = JSON.stringify(s)
        if (key !== last) {
          last = key
          onSession(s)
        }
      }
      emit()
      listeners.add(emit)
      return () => listeners.delete(emit)
    },
    async signIn(test) {
      if (!test) throw new Error('The test sign-in needs a name and an email')
      const email = normalizeEmail(test.email)
      const data = load()
      // There is no console to add the first admin in the stand-in: the first person to sign in is admin.
      if (Object.keys(data.members!).length === 0) {
        data.members![email] = { email, name: test.name.trim(), role: 'admin', addedBy: 'first sign-in', addedAt: new Date().toISOString() }
        save(data)
      }
      writeSession({ uid: 'standin:' + email, name: test.name.trim(), email, photoURL: '' })
    },
    async signOut() {
      writeSession(null)
    },
    watchRole(email, onRole) {
      return watch(() => onRole(roleOf(email)))
    },
    watchMembers(onMembers, onError) {
      return watch(() => {
        const s = readSession()
        if (!s || roleOf(s.email) !== 'admin') onError(new OpError('not_allowed', 'Only admins can see the members list.'))
        else onMembers(Object.values(load().members!))
      })
    },
    async saveMember(member, by) {
      await wait()
      requireAdmin(by)
      const data = load()
      const m = { ...member, email: normalizeEmail(member.email) }
      const problem = memberChangeProblem(Object.values(data.members!), { type: 'set', member: m })
      if (problem) throw new OpError('invalid', problem)
      data.members![m.email] = m
      save(data)
    },
    async removeMember(email, by) {
      await wait()
      requireAdmin(by)
      const data = load()
      const problem = memberChangeProblem(Object.values(data.members!), { type: 'remove', email })
      if (problem) throw new OpError('invalid', problem)
      delete data.members![email]
      save(data)
    },
  }
}

// ---- Firebase (loaded only when configured, so the stand-in build stays small) ----

function lazyFirebase(): Backend {
  const mod = import('./firebase')
  /** Starts a listener once the Firebase code has loaded; the returned stop works before that too. */
  const later = (start: (m: Awaited<typeof mod>) => Stop, onError?: OnError): Stop => {
    let stop: Stop | null = null
    let stopped = false
    mod.then(
      (m) => {
        if (!stopped) stop = start(m)
      },
      (e) => onError?.(e instanceof Error ? e : new Error(String(e))),
    )
    return () => {
      stopped = true
      stop?.()
    }
  }
  return {
    kind: 'firebase',
    subscribe: (uid, onFeed, onError) => later((m) => m.subscribe(uid, onFeed, onError), onError),
    commit: async (op, actor, local) => (await mod).commit(op, actor, local),
    watchSession: (onSession) => later((m) => m.watchSession(onSession)),
    signIn: async () => (await mod).signIn(),
    signOut: async () => (await mod).signOut(),
    watchRole: (email, onRole, onError) => later((m) => m.watchRole(email, onRole, onError), onError),
    watchMembers: (onMembers, onError) => later((m) => m.watchMembers(onMembers, onError), onError),
    saveMember: async (member, by) => (await mod).saveMember(member, by),
    removeMember: async (email, by) => (await mod).removeMember(email, by),
  }
}

export const backend: Backend = FIREBASE_CONFIG ? lazyFirebase() : standInBackend()
