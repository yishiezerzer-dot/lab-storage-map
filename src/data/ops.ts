// The edit operations, as pure functions over a Snapshot. Both backends (Firestore and the
// in-browser stand-in) run every change through applyOp, so the app shows exactly what gets saved.
import { unitFor } from '@/lib/units'
import {
  ENTITIES,
  makeItem,
  type ActivityAction,
  type ActivityEntry,
  type Actor,
  type Entity,
  type Item,
  type ReorderRequest,
  type Room,
  type Section,
  type Snapshot,
  type Unit,
} from './types'

export type AnyRecord = { id: string; version?: number; [key: string]: unknown }
/** A row to create (no version) or update (version = the version it was read at). */
export type OpRecord = { id: string } & (
  | Partial<Room>
  | Partial<Unit>
  | Partial<Section>
  | Partial<Item>
  | Partial<ReorderRequest>
)

export type Op =
  /** Create (no existing id) or update (record.version must equal the stored version). */
  | { type: 'upsert'; entity: Entity; record: OpRecord }
  /** Delete with cascade: room (and its extra pieces) > units > sections > items. */
  | { type: 'delete'; entity: Entity; id: string }
  /** Change an item's amount by a delta, so simultaneous +/- from two people both count. */
  | { type: 'adjust'; id: string; delta: number }
  /** "Used some": lower the amount and note it in the change feed. Sets the opened date on first use. */
  | { type: 'use'; id: string; amount: number }
  /** Fill an empty database. Refused if anything is already there. */
  | { type: 'loadStarter'; data: Snapshot }
  /** Several edits applied together or not at all (a room resize plus the shifts that keep its cabinets in place). */
  | { type: 'batch'; ops: Op[] }

export type ErrorCode = 'conflict' | 'not_allowed' | 'not_found' | 'not_empty' | 'invalid' | 'server'

/** An activity line before the backend gives it an id. */
export type ActivityDraft = Omit<ActivityEntry, 'id'>

export class OpError extends Error {
  code: ErrorCode
  constructor(code: ErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

const PARENT: Partial<Record<Entity, { key: string; entity: Entity; optional?: boolean }>> = {
  units: { key: 'roomId', entity: 'rooms' },
  sections: { key: 'unitId', entity: 'units' },
  // An item may have no location yet ('').
  items: { key: 'sectionId', entity: 'sections', optional: true },
}

const CHILD: Partial<Record<Entity, { key: string; entity: Entity }>> = {
  rooms: { key: 'roomId', entity: 'units' },
  units: { key: 'unitId', entity: 'sections' },
  sections: { key: 'sectionId', entity: 'items' },
}

/** Entities whose rows carry who changed them last and when. */
const STAMPED: Entity[] = ['items', 'reorder']

function clone(db: Snapshot): Snapshot {
  return {
    rooms: [...db.rooms],
    units: [...db.units],
    sections: [...db.sections],
    items: [...db.items],
    reorder: [...db.reorder],
  }
}

const label = (r: AnyRecord | undefined) => String(r?.name ?? r?.label ?? '')
const today = (now: string) => now.slice(0, 10)
const trim = (n: number) => +n.toFixed(6)

export function applyOp(db: Snapshot, op: Op, actor: Actor, now: string): { db: Snapshot; log: ActivityDraft[] } {
  const next = clone(db)
  const log: ActivityDraft[] = []
  const rows = (e: Entity) => next[e] as unknown as AnyRecord[]
  const setRows = (e: Entity, r: AnyRecord[]) => {
    ;(next as unknown as Record<Entity, AnyRecord[]>)[e] = r
  }
  const note = (action: ActivityAction, entity: ActivityDraft['entity'], rec: AnyRecord | undefined, details = '') => {
    const item = entity === 'items' ? (rec as Item | undefined) : undefined
    log.push({
      at: now,
      uid: actor.uid,
      who: actor.name,
      action,
      entity,
      entityId: rec?.id ?? '',
      name: label(rec),
      details,
      private: Boolean(item?.private),
      owner: item?.private ? item.owner : '',
    })
  }

  if (op.type === 'upsert') {
    if (!ENTITIES.includes(op.entity)) throw new OpError('invalid', 'Unknown table ' + op.entity)
    const rec = op.record as AnyRecord
    if (!rec || !rec.id) throw new OpError('invalid', 'Record needs an id')
    const list = rows(op.entity)
    const i = list.findIndex((r) => r.id === rec.id)
    const cur = i === -1 ? undefined : list[i]
    const parent = PARENT[op.entity]
    if (parent) {
      const parentId = String(rec[parent.key] ?? cur?.[parent.key] ?? '')
      if (!(parent.optional && parentId === '') && !rows(parent.entity).some((p) => p.id === parentId)) {
        throw new OpError('invalid', 'Parent ' + parent.key + ' does not exist')
      }
    }
    const stamp = STAMPED.includes(op.entity) ? { updatedBy: actor.name, updatedAt: now } : {}

    if (!cur) {
      let row: AnyRecord = { ...rec, ...stamp, version: 1 }
      if (op.entity === 'items') {
        row = makeItem({
          owner: actor.uid,
          ownerName: actor.name,
          ...(rec as Partial<Item>),
          // Kept when a deleted item is brought back by undo.
          createdBy: String(rec.createdBy ?? '') || actor.name,
          createdAt: String(rec.createdAt ?? '') || now,
          ...stamp,
          id: rec.id,
          version: 1,
        }) as unknown as AnyRecord
      } else if (op.entity === 'reorder') {
        row = { status: 'needed', itemId: '', amount: '', note: '', ...rec, requestedBy: String(rec.requestedBy ?? '') || actor.name, requestedAt: String(rec.requestedAt ?? '') || now, ...stamp, version: 1 }
      }
      list.push(row)
      note('create', op.entity, row)
    } else {
      if (Number(rec.version) !== Number(cur.version)) {
        throw new OpError('conflict', 'Someone else changed this in the meantime')
      }
      const row: AnyRecord = { ...cur, ...rec, ...stamp, version: Number(cur.version) + 1 }
      // An item with no owner (the starter examples) becomes the private item of whoever makes it private.
      if (op.entity === 'items' && row.private && !row.owner) Object.assign(row, { owner: actor.uid, ownerName: actor.name })
      list[i] = row
      const moved = op.entity === 'items' && 'sectionId' in rec && rec.sectionId !== cur.sectionId
      note(moved ? 'move' : 'update', op.entity, row)
    }
    return { db: next, log }
  }

  if (op.type === 'delete') {
    if (!ENTITIES.includes(op.entity)) throw new OpError('invalid', 'Unknown table ' + op.entity)
    const target = rows(op.entity).find((r) => r.id === op.id)
    if (!target) throw new OpError('not_found', 'Already deleted')
    // Collect the ids to remove at each level, walking down the hierarchy.
    let entity: Entity | undefined = op.entity
    let ids = new Set([op.id])
    if (op.entity === 'rooms') for (const r of rows('rooms')) if (r.partOf === op.id) ids.add(r.id)
    let removedItems = 0
    while (entity) {
      const current: Entity = entity
      const removing = ids
      if (current === 'items') removedItems += rows('items').filter((r) => removing.has(r.id)).length
      setRows(current, rows(current).filter((r) => !removing.has(r.id)))
      const child: { key: string; entity: Entity } | undefined = CHILD[current]
      if (!child) break
      ids = new Set(rows(child.entity).filter((r) => removing.has(String(r[child.key]))).map((r) => r.id))
      entity = ids.size ? child.entity : undefined
    }
    const cascade = op.entity !== 'items' && removedItems ? `with ${removedItems} item${removedItems === 1 ? '' : 's'}` : ''
    note('delete', op.entity, target, cascade)
    return { db: next, log }
  }

  if (op.type === 'adjust' || op.type === 'use') {
    const change = op.type === 'adjust' ? Number(op.delta) : -Number(op.amount)
    if (!Number.isFinite(change)) throw new OpError('invalid', 'The amount must be a number')
    if (op.type === 'use' && !(Number(op.amount) > 0)) throw new OpError('invalid', 'Enter how much you used')
    const i = next.items.findIndex((r) => r.id === op.id)
    if (i === -1) throw new OpError('not_found', 'Item no longer exists')
    const cur = next.items[i]
    const quantity = trim(Math.max(0, cur.quantity + change))
    const row: Item = {
      ...cur,
      quantity,
      ...(op.type === 'use' && !cur.openedAt ? { openedAt: today(now) } : {}),
      updatedBy: actor.name,
      updatedAt: now,
      version: cur.version + 1,
    }
    next.items[i] = row
    const unit = (n: number) => (cur.unit ? ' ' + unitFor(n, cur.unit) : '')
    note(
      op.type,
      'items',
      row as unknown as AnyRecord,
      op.type === 'use' ? `used ${trim(Number(op.amount))}${unit(trim(Number(op.amount)))}, ${quantity}${unit(quantity)} left` : `${cur.quantity} → ${quantity}${unit(quantity)}`,
    )
    return { db: next, log }
  }

  if (op.type === 'loadStarter') {
    if (ENTITIES.some((e) => db[e].length > 0)) throw new OpError('not_empty', 'The database already has data')
    for (const e of ENTITIES) {
      setRows(e, ((op.data[e] ?? []) as unknown as AnyRecord[]).map((r) => ({ ...r, version: 1 })))
    }
    note('loadStarter', 'all', undefined, op.data.units.length + ' units, ' + op.data.items.length + ' example items')
    return { db: next, log }
  }

  if (op.type === 'batch') {
    if (!Array.isArray(op.ops) || op.ops.some((o) => !o || o.type === 'batch' || o.type === 'loadStarter')) {
      throw new OpError('invalid', 'A batch holds upserts, deletes and amount changes only')
    }
    let cur = next
    for (const o of op.ops) {
      const out = applyOp(cur, o, actor, now)
      cur = out.db
      log.push(...out.log)
    }
    return { db: cur, log }
  }

  throw new OpError('invalid', 'Unknown operation')
}

// ---- Coercion of stored rows (older or hand-edited documents may miss fields) ----

const num = (v: unknown, d = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : d
}
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const bool = (v: unknown) => v === true || String(v).toLowerCase() === 'true'
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : [])
const rot = (v: unknown) => {
  const r = ((Math.round(num(v) / 90) * 90) % 360 + 360) % 360
  return r as 0 | 90 | 180 | 270
}

export function normalizeItem(r: Record<string, unknown>): Item {
  const links = Array.isArray(r.links) ? (r.links as Record<string, unknown>[]) : []
  return makeItem({
    id: str(r.id),
    kind: r.kind === 'product' ? 'product' : 'reagent',
    sectionId: str(r.sectionId),
    name: str(r.name),
    synonyms: strs(r.synonyms),
    code: str(r.code),
    cas: str(r.cas),
    pubchemCid: str(r.pubchemCid),
    smiles: str(r.smiles),
    molfile: str(r.molfile),
    category: str(r.category),
    supplier: str(r.supplier),
    catalogNo: str(r.catalogNo),
    lot: str(r.lot),
    purity: str(r.purity),
    hazard: str(r.hazard),
    containerSize: str(r.containerSize),
    quantity: num(r.quantity),
    unit: str(r.unit),
    minQuantity: num(r.minQuantity),
    receivedAt: str(r.receivedAt),
    openedAt: str(r.openedAt),
    expiresAt: str(r.expiresAt),
    private: bool(r.private),
    owner: str(r.owner),
    ownerName: str(r.ownerName),
    tags: strs(r.tags),
    project: str(r.project),
    notes: str(r.notes),
    links: links.map((l) => ({ label: str(l?.label), url: str(l?.url) })).filter((l) => l.url),
    photoId: str(r.photoId),
    isExample: bool(r.isExample),
    createdBy: str(r.createdBy),
    createdAt: str(r.createdAt),
    updatedBy: str(r.updatedBy),
    updatedAt: str(r.updatedAt),
    version: num(r.version, 1),
  })
}

export type RawSnapshot = Partial<Record<Entity, Record<string, unknown>[]>>

export function normalizeSnapshot(raw: RawSnapshot): Snapshot {
  const rows = (e: Entity) => (Array.isArray(raw[e]) ? raw[e]! : []).filter((r) => str(r.id) !== '')
  return {
    rooms: rows('rooms').map((r) => ({
      id: str(r.id),
      name: str(r.name),
      x: num(r.x),
      z: num(r.z),
      width: num(r.width, 4),
      depth: num(r.depth, 4),
      color: str(r.color) || '#eef1f4',
      partOf: str(r.partOf),
      version: num(r.version, 1),
    })),
    units: rows('units').map((r) => ({
      id: str(r.id),
      roomId: str(r.roomId),
      name: str(r.name),
      type: (str(r.type) || 'cabinet') as Unit['type'],
      x: num(r.x),
      z: num(r.z),
      rotation: rot(r.rotation),
      width: num(r.width, 1),
      depth: num(r.depth, 0.5),
      height: num(r.height, 2),
      version: num(r.version, 1),
    })),
    sections: rows('sections').map((r) => ({
      id: str(r.id),
      unitId: str(r.unitId),
      kind: str(r.kind) === 'drawer' ? 'drawer' : 'shelf',
      index: num(r.index, 1),
      label: str(r.label),
      ...(num(r.column, 1) > 1 ? { column: num(r.column, 1) } : {}),
      version: num(r.version, 1),
    })),
    items: rows('items').map(normalizeItem),
    reorder: rows('reorder').map((r) => ({
      id: str(r.id),
      name: str(r.name),
      itemId: str(r.itemId),
      amount: str(r.amount),
      note: str(r.note),
      status: r.status === 'ordered' || r.status === 'arrived' ? r.status : 'needed',
      requestedBy: str(r.requestedBy),
      requestedAt: str(r.requestedAt),
      updatedBy: str(r.updatedBy),
      updatedAt: str(r.updatedAt),
      version: num(r.version, 1),
    })),
  }
}

export const newId = (prefix: string) =>
  prefix + '-' + (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)).slice(0, 8)
