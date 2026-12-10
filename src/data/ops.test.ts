import { describe, expect, it } from 'vitest'
import { applyOp, normalizeSnapshot, OpError } from './ops'
import { starterSnapshot } from './starter'
import { emptySnapshot } from './types'

const DANA = { uid: 'u-dana', name: 'Dana' }
const NOW = '2026-12-09T10:00:00.000Z'
const run = (db = starterSnapshot(), op: Parameters<typeof applyOp>[1]) => applyOp(db, op, DANA, NOW)
const code = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e instanceof OpError ? e.code : 'other'
  }
  return 'ok'
}

describe('adjust', () => {
  it('applies deltas so two simultaneous -1s both count', () => {
    let db = starterSnapshot()
    const before = db.items.find((i) => i.id === 'ex-1')!.quantity
    db = run(db, { type: 'adjust', id: 'ex-1', delta: -1 }).db
    db = run(db, { type: 'adjust', id: 'ex-1', delta: -1 }).db
    const after = db.items.find((i) => i.id === 'ex-1')!
    expect(after.quantity).toBe(before - 2)
    expect(after.updatedBy).toBe('Dana')
    expect(after.version).toBe(3)
  })

  it('never goes below zero', () => {
    const { db } = run(undefined, { type: 'adjust', id: 'ex-1', delta: -99 })
    expect(db.items.find((i) => i.id === 'ex-1')!.quantity).toBe(0)
  })
})

describe('upsert', () => {
  it('creates with version 1 and stamps items', () => {
    const { db, log } = run(undefined, {
      type: 'upsert',
      entity: 'items',
      record: { id: 'n1', sectionId: 'amino-acids-s1', name: 'Alanine', quantity: 1, unit: 'bottles', category: '', notes: '', isExample: false },
    })
    const it = db.items.find((i) => i.id === 'n1')!
    expect(it).toMatchObject({ version: 1, updatedBy: 'Dana', updatedAt: NOW })
    expect(log[0]).toMatchObject({ action: 'create', entity: 'items', who: 'Dana' })
  })

  it('updates when the version matches and rejects a stale version', () => {
    const db0 = starterSnapshot()
    const unit = db0.units.find((u) => u.id === 'amino-acids')!
    const { db } = run(db0, { type: 'upsert', entity: 'units', record: { ...unit, x: 4.5 } })
    expect(db.units.find((u) => u.id === 'amino-acids')).toMatchObject({ x: 4.5, version: 2 })
    expect(code(() => run(db, { type: 'upsert', entity: 'units', record: { ...unit, x: 5 } }))).toBe('conflict')
  })

  it('refuses records whose parent does not exist', () => {
    expect(code(() => run(undefined, { type: 'upsert', entity: 'sections', record: { id: 'x', unitId: 'nope' } }))).toBe('invalid')
  })
})

describe('delete', () => {
  it('cascades from a unit to its sections and items', () => {
    const { db } = run(undefined, { type: 'delete', entity: 'units', id: 'amino-acids' })
    expect(db.units.some((u) => u.id === 'amino-acids')).toBe(false)
    expect(db.sections.some((s) => s.unitId === 'amino-acids')).toBe(false)
    expect(db.items.some((i) => i.sectionId.startsWith('amino-acids'))).toBe(false)
    expect(db.items.length).toBe(starterSnapshot().items.length - 5)
  })

  it('cascades from a room all the way down', () => {
    const { db } = run(undefined, { type: 'delete', entity: 'rooms', id: 'microscopy' })
    expect(db.units.some((u) => u.roomId === 'microscopy')).toBe(false)
    expect(db.items.some((i) => i.sectionId.startsWith('micro-'))).toBe(false)
  })

  it('reports an already-deleted record', () => {
    expect(code(() => run(undefined, { type: 'delete', entity: 'items', id: 'gone' }))).toBe('not_found')
  })
})

describe('loadStarter', () => {
  it('fills an empty database and refuses a non-empty one', () => {
    const { db } = run(emptySnapshot(), { type: 'loadStarter', data: starterSnapshot() })
    expect(db.units.length).toBe(starterSnapshot().units.length)
    expect(code(() => run(db, { type: 'loadStarter', data: starterSnapshot() }))).toBe('not_empty')
  })
})

describe('normalizeSnapshot', () => {
  it('coerces strings and blanks from stored rows', () => {
    const s = normalizeSnapshot({
      units: [{ id: 'u', roomId: 'r', name: 'C', type: 'cabinet', x: '1.5', z: '', rotation: '450', width: '1', depth: '0.5', height: '2', version: '3' }],
      items: [{ id: 'i', sectionId: 's', name: 'N', quantity: '', isExample: 'TRUE' }, { id: '' }],
    })
    expect(s.units[0]).toMatchObject({ x: 1.5, z: 0, rotation: 90, version: 3 })
    expect(s.items).toHaveLength(1)
    expect(s.items[0]).toMatchObject({ quantity: 0, isExample: true })
  })
})

describe('room pieces and batches', () => {
  const db = starterSnapshot()
  const room = db.rooms.find((r) => r.id === 'microscopy')!
  const unit = db.units.find((u) => u.roomId === 'microscopy')!
  const withPiece = applyOp(
    db,
    { type: 'upsert', entity: 'rooms', record: { id: 'pc', name: '', x: 0, z: 5, width: 2, depth: 2, color: '', partOf: room.id } },
    DANA,
    'now',
  ).db

  it('applies every edit in a batch together', () => {
    const out = applyOp(
      withPiece,
      {
        type: 'batch',
        ops: [
          { type: 'upsert', entity: 'rooms', record: { ...room, x: 15, width: 5.8 } },
          { type: 'upsert', entity: 'units', record: { ...unit, x: unit.x + 1 } },
        ],
      },
      DANA,
      'now',
    )
    expect(out.db.rooms.find((r) => r.id === room.id)!.x).toBe(15)
    expect(out.db.units.find((u) => u.id === unit.id)!.x).toBe(unit.x + 1)
    expect(out.log).toHaveLength(2)
  })

  it('refuses the whole batch if one edit conflicts', () => {
    const stale = { ...unit, version: 99, x: 0 }
    expect(() =>
      applyOp(
        withPiece,
        {
          type: 'batch',
          ops: [
            { type: 'upsert', entity: 'rooms', record: { ...room, x: 15 } },
            { type: 'upsert', entity: 'units', record: stale },
          ],
        },
        DANA,
        'now',
      ),
    ).toThrow(OpError)
    expect(withPiece.rooms.find((r) => r.id === room.id)!.x).toBe(room.x)
  })

  it('deletes a room together with its extra pieces', () => {
    const out = applyOp(withPiece, { type: 'delete', entity: 'rooms', id: room.id }, DANA, 'now').db
    expect(out.rooms.some((r) => r.id === 'pc' || r.id === room.id)).toBe(false)
  })
})

describe('used some', () => {
  it('lowers the amount, sets the opened date once and says how much was used', () => {
    const { db, log } = run(undefined, { type: 'use', id: 'ex-1', amount: 0.5 })
    const item = db.items.find((i) => i.id === 'ex-1')!
    expect(item).toMatchObject({ quantity: 1.5, openedAt: '2026-12-09', updatedBy: 'Dana' })
    expect(log[0]).toMatchObject({ action: 'use', name: 'Glycine', details: 'used 0.5 bottles, 1.5 bottles left', private: false })
    const later = applyOp(db, { type: 'use', id: 'ex-1', amount: 1 }, DANA, '2027-03-01T09:00:00.000Z').db
    expect(later.items.find((i) => i.id === 'ex-1')!.openedAt).toBe('2026-12-09')
  })

  it('refuses a zero or negative amount', () => {
    expect(code(() => run(undefined, { type: 'use', id: 'ex-1', amount: 0 }))).toBe('invalid')
    expect(code(() => run(undefined, { type: 'use', id: 'ex-1', amount: -2 }))).toBe('invalid')
  })
})

describe('items', () => {
  it('a new item belongs to its creator and records who and when', () => {
    const { db } = run(undefined, { type: 'upsert', entity: 'items', record: { id: 'p1', kind: 'product', name: 'Compound 7', private: true } })
    expect(db.items.find((i) => i.id === 'p1')).toMatchObject({
      owner: 'u-dana',
      ownerName: 'Dana',
      createdBy: 'Dana',
      createdAt: NOW,
      sectionId: '',
      tags: [],
      version: 1,
    })
  })

  it('logs a change of shelf as a move, and private changes as private to the owner', () => {
    const { db, log } = run(undefined, {
      type: 'upsert',
      entity: 'items',
      record: { id: 'p1', name: 'Compound 7', private: true, sectionId: 'amino-acids-s1' },
    })
    expect(log[0]).toMatchObject({ action: 'create', private: true, owner: 'u-dana' })
    const moved = applyOp(db, { type: 'upsert', entity: 'items', record: { id: 'p1', sectionId: 'amino-acids-s2', version: 1 } }, DANA, NOW)
    expect(moved.log[0]).toMatchObject({ action: 'move', private: true })
  })

  it('an example item with no owner becomes the private item of whoever makes it private', () => {
    const { db, log } = run(undefined, { type: 'upsert', entity: 'items', record: { id: 'ex-1', private: true, version: 1 } })
    expect(db.items.find((i) => i.id === 'ex-1')).toMatchObject({ private: true, owner: 'u-dana', ownerName: 'Dana' })
    expect(log[0]).toMatchObject({ private: true, owner: 'u-dana' })
  })

  it('a delete of a unit says how many items went with it', () => {
    const { log } = run(undefined, { type: 'delete', entity: 'units', id: 'amino-acids' })
    expect(log[0]).toMatchObject({ action: 'delete', name: expect.stringContaining('Amino'), details: 'with 5 items' })
  })
})

describe('reorder list', () => {
  it('a request starts as needed and moves on with versions', () => {
    const { db } = run(undefined, { type: 'upsert', entity: 'reorder', record: { id: 'r1', name: 'Methanol 2.5 L' } })
    expect(db.reorder[0]).toMatchObject({ status: 'needed', requestedBy: 'Dana', requestedAt: NOW, version: 1 })
    const ordered = run(db, { type: 'upsert', entity: 'reorder', record: { id: 'r1', status: 'ordered', version: 1 } }).db
    expect(ordered.reorder[0]).toMatchObject({ status: 'ordered', version: 2, requestedBy: 'Dana' })
  })
})
