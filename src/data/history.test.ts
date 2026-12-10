import { describe, expect, it } from 'vitest'
import { changedIds, opsToReach, pick } from './history'
import { applyOp, type Op } from './ops'
import { starterSnapshot } from './starter'
import { emptySnapshot, type Snapshot } from './types'

const T = { uid: 't', name: 't' }
const run = (db: Snapshot, op: Op) => applyOp(db, op, T, '2026-12-09').db
const base = () => run(starterSnapshot(), { type: 'batch', ops: [] })
const loaded = () => applyOp(emptySnapshot(), { type: 'loadStarter', data: starterSnapshot() }, T, '').db
// Compares content only: versions and stamps change, and restored rows come back at the end of their table.
const noVersions = (db: Snapshot) => {
  const plain = JSON.parse(JSON.stringify(db, (k, v) => (k === 'version' || k === 'updatedAt' || k === 'updatedBy' || k === 'createdAt' || k === 'createdBy' ? undefined : v)))
  for (const k of Object.keys(plain)) plain[k].sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id))
  return plain
}

/** Do op, then undo it via the recorded rows, then redo it. */
function roundTrip(db: Snapshot, op: Op) {
  const after = run(db, op)
  const ids = changedIds(db, after)
  const before = pick(db, ids)
  const afterRows = pick(after, ids)
  const undone = run(after, { type: 'batch', ops: opsToReach(after, before) })
  const redone = run(undone, { type: 'batch', ops: opsToReach(undone, afterRows) })
  return { after, undone, redone }
}

describe('undo / redo', () => {
  it('moves a unit back and forth', () => {
    const db = loaded()
    const u = db.units.find((x) => x.id === 'ovens')!
    const { undone, redone } = roundTrip(db, { type: 'upsert', entity: 'units', record: { ...u, x: u.x + 1 } })
    expect(undone.units.find((x) => x.id === 'ovens')!.x).toBe(u.x)
    expect(redone.units.find((x) => x.id === 'ovens')!.x).toBe(u.x + 1)
  })

  it('brings back a deleted cabinet with its shelves and items', () => {
    const db = loaded()
    const { after, undone, redone } = roundTrip(db, { type: 'delete', entity: 'units', id: 'amino-acids' })
    expect(after.items.some((i) => i.sectionId.startsWith('amino-acids'))).toBe(false)
    expect(noVersions(undone)).toEqual(noVersions(db))
    expect(noVersions(redone)).toEqual(noVersions(after))
  })

  it('removes a newly created unit on undo', () => {
    const db = loaded()
    const { undone } = roundTrip(db, {
      type: 'batch',
      ops: [
        { type: 'upsert', entity: 'units', record: { id: 'u-new', roomId: 'main-lab', name: 'N', type: 'cabinet', x: 1, z: 1, rotation: 0, width: 1, depth: 1, height: 1 } },
        { type: 'upsert', entity: 'sections', record: { id: 's-new', unitId: 'u-new', kind: 'shelf', index: 1, label: 'Shelf 1' } },
      ],
    })
    expect(noVersions(undone)).toEqual(noVersions(db))
  })

  it('restores a deleted room with its pieces and units', () => {
    const db = loaded()
    const { undone } = roundTrip(db, { type: 'delete', entity: 'rooms', id: 'main-lab' })
    expect(noVersions(undone)).toEqual(noVersions(db))
  })

  it('has nothing to do when the rows already match', () => {
    const db = base()
    expect(opsToReach(db, pick(db, changedIds(db, db)))).toEqual([])
  })
})
