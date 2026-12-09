// Undo/redo. Each change is remembered as the rows it touched, before and after. Undo (and redo)
// writes the remembered rows back as one batch, at their current versions, so it also undoes the
// cascades (deleting a cabinet removes its shelves and items; undo brings all of them back).
import { applyOp, type AnyRecord, type Op } from './ops'
import type { Entity, Snapshot } from './types'

const ENTITIES: Entity[] = ['rooms', 'units', 'sections', 'items']

/** Rows by entity and id; null = the row did not exist. */
export type Rows = Record<Entity, Record<string, AnyRecord | null>>

export interface HistoryEntry {
  before: Rows
  after: Rows
}

const table = (db: Snapshot, e: Entity) => db[e] as unknown as AnyRecord[]
const same = (a: AnyRecord, b: AnyRecord) => JSON.stringify(a) === JSON.stringify(b)

/** Ids of every row that differs between two snapshots. */
export function changedIds(a: Snapshot, b: Snapshot): Record<Entity, string[]> {
  const out = {} as Record<Entity, string[]>
  for (const e of ENTITIES) {
    const ma = new Map(table(a, e).map((r) => [r.id, r]))
    const mb = new Map(table(b, e).map((r) => [r.id, r]))
    const ids = new Set([...ma.keys(), ...mb.keys()])
    out[e] = [...ids].filter((id) => {
      const ra = ma.get(id)
      const rb = mb.get(id)
      return !ra || !rb || !same(ra, rb)
    })
  }
  return out
}

/** The listed rows as they are in db (null where missing). */
export function pick(db: Snapshot, ids: Record<Entity, string[]>): Rows {
  const out = {} as Rows
  for (const e of ENTITIES) {
    const m = new Map(table(db, e).map((r) => [r.id, r]))
    out[e] = Object.fromEntries(ids[e].map((id) => [id, m.get(id) ?? null]))
  }
  return out
}

export const idsOf = (rows: Rows) =>
  Object.fromEntries(ENTITIES.map((e) => [e, Object.keys(rows[e])])) as Record<Entity, string[]>

const strip = (r: AnyRecord) => {
  const { version: _v, updatedBy: _b, updatedAt: _a, ...rest } = r
  return rest
}

/** Ops that make db's rows match target: parents are (re)created first, then rows are deleted
 *  top-down (skipping ones a cascade already removed). Empty if nothing needs to change. */
export function opsToReach(db: Snapshot, target: Rows): Op[] {
  const ops: Op[] = []
  let cur = db
  const push = (op: Op) => {
    cur = applyOp(cur, op, '', '').db
    ops.push(op)
  }
  for (const e of ENTITIES) {
    for (const [id, want] of Object.entries(target[e])) {
      if (!want) continue
      const have = table(cur, e).find((r) => r.id === id)
      if (have && same(strip(have), strip(want))) continue
      push({ type: 'upsert', entity: e, record: { ...strip(want), id, ...(have ? { version: have.version } : {}) } })
    }
  }
  for (const e of ENTITIES) {
    for (const [id, want] of Object.entries(target[e])) {
      if (want) continue
      if (table(cur, e).some((r) => r.id === id)) push({ type: 'delete', entity: e, id })
    }
  }
  return ops
}
