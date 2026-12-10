// How the Snapshot is stored as documents. Firestore's free plan allows 50,000 reads a day, so rows
// are bundled: opening the app reads ~100 documents, not one per item.
//
//   rooms/{roomId}     a room, its extra pieces, its units and their shelves/drawers
//   shelves/{unitId}   the lab items stored in one unit (shelves/_unplaced: lab items with no location)
//   private/{uid}      one person's private items, plus the change feed of those items
//   reorder/{id}       one reorder request
//   activity/{id}      one line of the public change feed
//
// Saving a change (runOp) reads the documents it touches, applies the op to that fresh data and
// writes back only the documents that differ, all inside one transaction.
import { applyOp, newId, normalizeSnapshot, type ActivityDraft, type Op, type RawSnapshot } from './ops'
import type { ActivityEntry, Actor, Entity, Snapshot } from './types'

export type DocData = Record<string, unknown>
/** Document path -> data. */
export type Docs = Map<string, DocData>

export const UNPLACED = '_unplaced'
/** Private change feed kept per person (newest first). */
export const PRIVATE_ACTIVITY_LIMIT = 100

/** The documents a snapshot is stored as. Empty item bundles are left out. */
export function toDocs(db: Snapshot): Docs {
  const docs: Docs = new Map()
  const topRoom = new Map(db.rooms.map((r) => [r.id, r.partOf || r.id]))
  const unitDoc = new Map<string, string>()
  const bundle = (path: string, init: () => DocData) => {
    if (!docs.has(path)) docs.set(path, init())
    return docs.get(path)!
  }
  const roomBundle = (roomId: string) =>
    bundle('rooms/' + (topRoom.get(roomId) ?? roomId), () => ({ rooms: [], units: [], sections: [] }))
  const push = (doc: DocData, key: string, row: unknown) => (doc[key] as unknown[]).push(row)

  for (const r of db.rooms) push(roomBundle(r.id), 'rooms', r)
  for (const u of db.units) {
    push(roomBundle(u.roomId), 'units', u)
    unitDoc.set(u.id, 'rooms/' + (topRoom.get(u.roomId) ?? u.roomId))
  }
  const sectionUnit = new Map(db.sections.map((s) => [s.id, s.unitId]))
  for (const s of db.sections) {
    const path = unitDoc.get(s.unitId) ?? 'rooms/' + UNPLACED
    push(bundle(path, () => ({ rooms: [], units: [], sections: [] })), 'sections', s)
  }
  for (const it of db.items) {
    const path = it.private ? 'private/' + it.owner : 'shelves/' + (sectionUnit.get(it.sectionId) || UNPLACED)
    push(bundle(path, () => ({ items: [] })), 'items', it)
  }
  for (const r of db.reorder) docs.set('reorder/' + r.id, { ...r })
  return docs
}

/** The snapshot stored in a set of documents. */
export function fromDocs(docs: Docs): Snapshot {
  const raw: Record<Entity, Record<string, unknown>[]> = { rooms: [], units: [], sections: [], items: [], reorder: [] }
  for (const [path, data] of docs) {
    const [collection] = path.split('/')
    if (collection === 'rooms') {
      for (const key of ['rooms', 'units', 'sections'] as const) raw[key].push(...((data[key] as DocData[]) ?? []))
    } else if (collection === 'shelves' || collection === 'private') {
      raw.items.push(...((data.items as DocData[]) ?? []))
    } else if (collection === 'reorder') {
      raw.reorder.push(data)
    }
  }
  return normalizeSnapshot(raw as RawSnapshot)
}

const same = (a: DocData | undefined, b: DocData | undefined) => JSON.stringify(a) === JSON.stringify(b)

/** Documents to write (new or changed) and to delete, to go from `before` to `after`. */
export function diffDocs(before: Docs, after: Docs): { writes: Docs; deletes: string[] } {
  const writes: Docs = new Map()
  for (const [path, data] of after) if (!same(before.get(path), data)) writes.set(path, data)
  const deletes = [...before.keys()].filter((path) => !after.has(path))
  return { writes, deletes }
}

/** The documents a change would touch, judged from the local copy (the first guess for runOp). */
export function touchedPaths(local: Snapshot, op: Op, actor: Actor, now: string): string[] {
  const out = applyOp(local, op, actor, now)
  const { writes, deletes } = diffDocs(toDocs(local), toDocs(out.db))
  return [...writes.keys(), ...deletes]
}

/** The storage a transaction works on. get() calls all happen before any write. */
export interface Tx {
  get(path: string): Promise<DocData | null>
  set(path: string, data: DocData): void
  delete(path: string): void
  /** Add a line to the public change feed. */
  addActivity(entry: ActivityDraft): void
}

export type RunResult = { ok: true; db: Snapshot; log: ActivityDraft[] } | { ok: false; retry: string[] }

/**
 * One attempt at saving `op`: read the documents in `paths`, apply the op to that fresh data, write
 * the documents that changed. If the op turns out to touch a document that was not read, nothing is
 * written and the caller retries with the longer list. Throws OpError (conflict, not_found…) as applyOp does.
 */
export async function runOp(tx: Tx, op: Op, actor: Actor, local: Snapshot, now: string, paths: string[]): Promise<RunResult> {
  const read = new Map<string, DocData | null>()
  for (const path of paths) read.set(path, await tx.get(path))

  const docs = toDocs(local)
  for (const [path, data] of read) {
    if (data) docs.set(path, data)
    else docs.delete(path)
  }
  const fresh = fromDocs(docs)
  const out = applyOp(fresh, op, actor, now)
  const { writes, deletes } = diffDocs(toDocs(fresh), toDocs(out.db))
  const missing = [...writes.keys(), ...deletes].filter((p) => !read.has(p))
  if (missing.length) return { ok: false, retry: [...paths, ...missing] }

  // Private changes go to the owner's own feed, inside their private document.
  const privateLog = new Map<string, ActivityEntry[]>()
  for (const entry of out.log) {
    if (!entry.private) {
      tx.addActivity(entry)
      continue
    }
    const path = 'private/' + entry.owner
    privateLog.set(path, [{ ...entry, id: newId('act') }, ...(privateLog.get(path) ?? [])])
  }
  for (const path of deletes) {
    if (privateLog.has(path)) writes.set(path, { items: [] })
    else tx.delete(path)
  }
  for (const [path, data] of writes) {
    const entries = privateLog.get(path)
    if (path.startsWith('private/')) {
      const old = (read.get(path)?.activity as ActivityEntry[] | undefined) ?? []
      tx.set(path, { ...data, activity: [...(entries ?? []), ...old].slice(0, PRIVATE_ACTIVITY_LIMIT) })
    } else {
      tx.set(path, data)
    }
  }
  return { ok: true, db: out.db, log: out.log }
}

/** What one person may read: everything public plus their own private document. */
export function visiblePaths(paths: Iterable<string>, uid: string | null): string[] {
  return [...paths].filter((p) => !p.startsWith('private/') || (uid !== null && p === 'private/' + uid))
}
