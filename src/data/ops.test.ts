import { describe, expect, it } from 'vitest'
import { applyOp, normalizeSnapshot, OpError } from './ops'
import { starterSnapshot } from './starter'
import { emptySnapshot } from './types'
import { mockApi } from './api'

const NOW = '2026-12-09T10:00:00.000Z'
const run = (db = starterSnapshot(), op: Parameters<typeof applyOp>[1]) => applyOp(db, op, 'Dana', NOW)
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
    expect(db.items.length).toBe(starterSnapshot().items.length - 4)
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
  it('fills an empty sheet and refuses a non-empty one', () => {
    const { db } = run(emptySnapshot(), { type: 'loadStarter', data: starterSnapshot() })
    expect(db.units.length).toBe(starterSnapshot().units.length)
    expect(code(() => run(db, { type: 'loadStarter', data: starterSnapshot() }))).toBe('not_empty')
  })
})

describe('normalizeSnapshot', () => {
  it('coerces Sheet strings and blanks', () => {
    const s = normalizeSnapshot({
      units: [{ id: 'u', roomId: 'r', name: 'C', type: 'cabinet', x: '1.5', z: '', rotation: '450', width: '1', depth: '0.5', height: '2', version: '3' }],
      items: [{ id: 'i', sectionId: 's', name: 'N', quantity: '', isExample: 'TRUE' }, { id: '' }],
    })
    expect(s.units[0]).toMatchObject({ x: 1.5, z: 0, rotation: 90, version: 3 })
    expect(s.items).toHaveLength(1)
    expect(s.items[0]).toMatchObject({ quantity: 0, isExample: true })
  })
})

describe('mockApi', () => {
  it('rejects a wrong passcode and saves with the right one', async () => {
    const api = mockApi(null, 0)
    const bad = await api.mutate({ passcode: 'nope', who: 'Dana', op: { type: 'loadStarter', data: starterSnapshot() } })
    expect(bad).toMatchObject({ ok: false, error: 'bad_passcode' })
    const good = await api.mutate({ passcode: 'lab', who: 'Dana', op: { type: 'loadStarter', data: starterSnapshot() } })
    expect(good.ok).toBe(true)
    expect((await api.fetchAll()).units.length).toBe(starterSnapshot().units.length)
  })
})

describe('room pieces and batches', () => {
  const db = starterSnapshot()
  const room = db.rooms.find((r) => r.id === 'microscopy')!
  const unit = db.units.find((u) => u.roomId === 'microscopy')!
  const withPiece = applyOp(
    db,
    { type: 'upsert', entity: 'rooms', record: { id: 'pc', name: '', x: 0, z: 5, width: 2, depth: 2, color: '', partOf: room.id } },
    'Dana',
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
      'Dana',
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
        'Dana',
        'now',
      ),
    ).toThrow(OpError)
    expect(withPiece.rooms.find((r) => r.id === room.id)!.x).toBe(room.x)
  })

  it('deletes a room together with its extra pieces', () => {
    const out = applyOp(withPiece, { type: 'delete', entity: 'rooms', id: room.id }, 'Dana', 'now').db
    expect(out.rooms.some((r) => r.id === 'pc' || r.id === room.id)).toBe(false)
  })
})
