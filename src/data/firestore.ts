// Firestore backend. Imported lazily by backend.ts only when FIREBASE_CONFIG is set.
import { initializeApp } from 'firebase/app'
import {
  collection,
  doc,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  type DocumentData,
} from 'firebase/firestore'
import { FIREBASE_CONFIG } from '@/config'
import { commitWith, sortActivity, type Feed } from './backend'
import { fromDocs, type DocData, type Docs } from './bundles'
import type { Op } from './ops'
import type { ActivityEntry, Actor, Snapshot } from './types'

export const app = initializeApp(FIREBASE_CONFIG!)
// Local copy in IndexedDB: a reload reads only what changed, and the lab stays readable offline.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  ignoreUndefinedProperties: true,
})

const PUBLIC_ACTIVITY_SHOWN = 100

export function subscribe(uid: string | null, onFeed: (feed: Feed) => void, onError: (error: Error) => void) {
  const docs: Docs = new Map()
  let publicActivity: ActivityEntry[] = []
  const reported = new Set<string>()
  const fromCache = new Map<string, boolean>()
  const sources = ['rooms', 'shelves', 'reorder', 'activity', ...(uid ? ['private'] : [])]

  const emit = () => {
    if (reported.size < sources.length) return // wait until every listener has answered once
    const mine = uid ? ((docs.get('private/' + uid)?.activity as ActivityEntry[] | undefined) ?? []) : []
    onFeed({
      db: fromDocs(docs),
      activity: sortActivity([...publicActivity, ...mine]),
      fromCache: [...fromCache.values()].some(Boolean),
    })
  }
  const fail = (e: Error) => onError(e)

  const stops = (['rooms', 'shelves', 'reorder'] as const).map((name) =>
    onSnapshot(
      collection(db, name),
      { includeMetadataChanges: true },
      (snap) => {
        for (const change of snap.docChanges()) {
          const path = name + '/' + change.doc.id
          if (change.type === 'removed') docs.delete(path)
          else docs.set(path, change.doc.data() as DocData)
        }
        reported.add(name)
        fromCache.set(name, snap.metadata.fromCache)
        emit()
      },
      fail,
    ),
  )
  stops.push(
    onSnapshot(
      query(collection(db, 'activity'), orderBy('at', 'desc'), limit(PUBLIC_ACTIVITY_SHOWN)),
      { includeMetadataChanges: true },
      (snap) => {
        publicActivity = snap.docs.map((d) => ({ ...(d.data() as Omit<ActivityEntry, 'id'>), id: d.id }))
        reported.add('activity')
        fromCache.set('activity', snap.metadata.fromCache)
        emit()
      },
      fail,
    ),
  )
  if (uid) {
    stops.push(
      onSnapshot(
        doc(db, 'private', uid),
        { includeMetadataChanges: true },
        (snap) => {
          if (snap.exists()) docs.set('private/' + uid, snap.data() as DocumentData)
          else docs.delete('private/' + uid)
          reported.add('private')
          fromCache.set('private', snap.metadata.fromCache)
          emit()
        },
        fail,
      ),
    )
  }
  return () => stops.forEach((stop) => stop())
}

export function commit(op: Op, actor: Actor, local: Snapshot): Promise<Snapshot> {
  return commitWith(
    (fn) =>
      runTransaction(db, (t) =>
        fn({
          get: async (path) => {
            const snap = await t.get(doc(db, path))
            return snap.exists() ? (snap.data() as DocData) : null
          },
          set: (path, data) => void t.set(doc(db, path), data),
          delete: (path) => void t.delete(doc(db, path)),
          addActivity: (entry) => void t.set(doc(collection(db, 'activity')), entry),
        }),
      ),
    op,
    actor,
    local,
  )
}
