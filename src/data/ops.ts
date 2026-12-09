// The edit operations, as pure functions. apps-script/Code.gs carries a plain-JS copy of
// applyOp; src/data/contract.test.ts runs the same cases against both so they cannot drift.
import type { Entity, Item, LogEntry, Room, Section, Snapshot, Unit } from './types'

export type AnyRecord = { id: string; version?: number; [key: string]: unknown }
/** A row to create (no version) or update (version = the version it was read at). */
export type OpRecord = { id: string } & (Partial<Room> | Partial<Unit> | Partial<Section> | Partial<Item>)

export type Op =
  /** Create (no existing id) or update (record.version must equal the stored version). */
  | { type: 'upsert'; entity: Entity; record: OpRecord }
  /** Delete with cascade: room (and its extra pieces) > units > sections > items. */
  | { type: 'delete'; entity: Entity; id: string }
  /** Change an item's quantity by a delta, so simultaneous +/- from two people both count. */
  | { type: 'adjust'; id: string; delta: number }
  /** Fill an empty Sheet. Refused if anything is already there. */
  | { type: 'loadStarter'; data: Snapshot }
  /** Several edits applied together or not at all (a room resize plus the shifts that keep its cabinets in place). */
  | { type: 'batch'; ops: Op[] }

export type ErrorCode = 'conflict' | 'bad_passcode' | 'not_found' | 'not_empty' | 'invalid' | 'server'

export interface MutateRequest {
  passcode: string
  who: string
  op: Op
}

export type MutateResponse =
  | { ok: true; data: Snapshot }
  | { ok: false; error: ErrorCode; message: string; data?: Snapshot }

export class OpError extends Error {
  code: ErrorCode
  constructor(code: ErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

const PARENT: Partial<Record<Entity, { key: string; entity: Entity }>> = {
  units: { key: 'roomId', entity: 'rooms' },
  sections: { key: 'unitId', entity: 'units' },
  items: { key: 'sectionId', entity: 'sections' },
}

const CHILD: Partial<Record<Entity, { key: string; entity: Entity }>> = {
  rooms: { key: 'roomId', entity: 'units' },
  units: { key: 'unitId', entity: 'sections' },
  sections: { key: 'sectionId', entity: 'items' },
}

const ENTITIES: Entity[] = ['rooms', 'units', 'sections', 'items']

function clone(db: Snapshot): Snapshot {
  return { rooms: [...db.rooms], units: [...db.units], sections: [...db.sections], items: [...db.items] }
}

export function applyOp(db: Snapshot, op: Op, who: string, now: string): { db: Snapshot; log: LogEntry[] } {
  const next = clone(db)
  const log: LogEntry[] = []
  const rows = (e: Entity) => next[e] as unknown as AnyRecord[]
  const setRows = (e: Entity, r: AnyRecord[]) => {
    ;(next as unknown as Record<Entity, AnyRecord[]>)[e] = r
  }
  const note = (action: string, entity: string, entityId: string, details: string) =>
    log.push({ timestamp: now, who, action, entity, entityId, details })

  if (op.type === 'upsert') {
    if (!ENTITIES.includes(op.entity)) throw new OpError('invalid', 'Unknown table ' + op.entity)
    const rec = op.record as AnyRecord
    if (!rec || !rec.id) throw new OpError('invalid', 'Record needs an id')
    const parent = PARENT[op.entity]
    if (parent && !rows(parent.entity).some((p) => p.id === rec[parent.key])) {
      throw new OpError('invalid', 'Parent ' + parent.key + ' does not exist')
    }
    const list = rows(op.entity)
    const i = list.findIndex((r) => r.id === rec.id)
    const stamp = op.entity === 'items' ? { updatedBy: who, updatedAt: now } : {}
    if (i === -1) {
      list.push({ ...rec, ...stamp, version: 1 })
      note('create', op.entity, rec.id, String(rec.name ?? rec.label ?? ''))
    } else {
      const cur = list[i]
      if (Number(rec.version) !== Number(cur.version)) {
        throw new OpError('conflict', 'Someone else changed this in the meantime')
      }
      list[i] = { ...cur, ...rec, ...stamp, version: Number(cur.version) + 1 }
      note('update', op.entity, rec.id, String(rec.name ?? rec.label ?? '') || String(cur.name ?? cur.label ?? ''))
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
    while (entity) {
      const current: Entity = entity
      const removing = ids
      setRows(current, rows(current).filter((r) => !removing.has(r.id)))
      const child: { key: string; entity: Entity } | undefined = CHILD[current]
      if (!child) break
      ids = new Set(rows(child.entity).filter((r) => removing.has(String(r[child.key]))).map((r) => r.id))
      entity = ids.size ? child.entity : undefined
    }
    note('delete', op.entity, op.id, String(target.name ?? target.label ?? ''))
    return { db: next, log }
  }

  if (op.type === 'adjust') {
    const delta = Number(op.delta)
    if (!Number.isFinite(delta)) throw new OpError('invalid', 'Delta must be a number')
    const i = next.items.findIndex((r) => r.id === op.id)
    if (i === -1) throw new OpError('not_found', 'Item no longer exists')
    const cur = next.items[i]
    const quantity = Math.max(0, Number(cur.quantity) + delta)
    next.items[i] = { ...cur, quantity, updatedBy: who, updatedAt: now, version: cur.version + 1 }
    note('adjust', 'items', op.id, cur.name + ': ' + cur.quantity + ' -> ' + quantity)
    return { db: next, log }
  }

  if (op.type === 'loadStarter') {
    if (ENTITIES.some((e) => db[e].length > 0)) throw new OpError('not_empty', 'The Sheet already has data')
    const data = op.data
    for (const e of ENTITIES) {
      setRows(e, (data[e] as unknown as AnyRecord[]).map((r) => ({ ...r, version: 1 })))
    }
    note('loadStarter', 'all', '', data.units.length + ' units, ' + data.items.length + ' items')
    return { db: next, log }
  }

  if (op.type === 'batch') {
    if (!Array.isArray(op.ops) || op.ops.some((o) => !o || o.type === 'batch' || o.type === 'loadStarter')) {
      throw new OpError('invalid', 'A batch holds upserts, deletes and adjusts only')
    }
    let cur = next
    for (const o of op.ops) {
      const out = applyOp(cur, o, who, now)
      cur = out.db
      log.push(...out.log)
    }
    return { db: cur, log }
  }

  throw new OpError('invalid', 'Unknown operation')
}

// ---- Coercion of rows coming back from the Sheet (numbers may arrive as strings, empty cells as '') ----

const num = (v: unknown, d = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : d
}
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const bool = (v: unknown) => v === true || String(v).toLowerCase() === 'true'
const rot = (v: unknown) => {
  const r = ((Math.round(num(v) / 90) * 90) % 360 + 360) % 360
  return r as 0 | 90 | 180 | 270
}

export function normalizeSnapshot(raw: Partial<Record<Entity, Record<string, unknown>[]>>): Snapshot {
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
      type: (str(r.type) || 'cabinet') as Snapshot['units'][number]['type'],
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
      version: num(r.version, 1),
    })),
    items: rows('items').map((r) => ({
      id: str(r.id),
      sectionId: str(r.sectionId),
      name: str(r.name),
      quantity: num(r.quantity),
      unit: str(r.unit),
      category: str(r.category),
      notes: str(r.notes),
      isExample: bool(r.isExample),
      updatedBy: str(r.updatedBy),
      updatedAt: str(r.updatedAt),
      version: num(r.version, 1),
    })),
  }
}

export const newId = (prefix: string) =>
  prefix + '-' + (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)).slice(0, 8)
