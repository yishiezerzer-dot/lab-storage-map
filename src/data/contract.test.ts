// apps-script/Code.gs carries a plain-JS copy of applyOp. Run identical operation sequences through
// both and require identical results, so the browser's optimistic updates match the Sheet.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { applyOp, OpError, type Op } from './ops'
import { starterSnapshot } from './starter'
import { emptySnapshot, type Snapshot } from './types'

type Apply = (db: Snapshot, op: Op, who: string, now: string) => { db: Snapshot; log: unknown[] }
const sandbox: Record<string, unknown> = {}
runInNewContext(readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8'), sandbox)
const gsApply = sandbox.applyOp as Apply

function runAll(apply: Apply, start: Snapshot, ops: Op[]) {
  let db = start
  return ops.map((op, i) => {
    try {
      const out = apply(db, op, 'Dana', `2026-12-09T10:00:0${i}.000Z`)
      db = out.db
      return { ok: true, db: JSON.parse(JSON.stringify(out.db)), log: JSON.parse(JSON.stringify(out.log)) }
    } catch (e) {
      return { ok: false, code: e instanceof OpError ? e.code : (e as { code?: string }).code }
    }
  })
}

const unit = starterSnapshot().units.find((u) => u.id === 'amino-acids')!
const micro = starterSnapshot().rooms.find((r) => r.id === 'microscopy')!
const cab = starterSnapshot().units.find((u) => u.roomId === 'microscopy')!
const piece = { id: 'pc', name: '', x: 0, z: 5, width: 2, depth: 2, color: '#fff', partOf: 'microscopy' }
const grow: Op = {
  type: 'batch',
  ops: [
    { type: 'upsert', entity: 'rooms', record: { ...micro, x: 15.5, width: 5.3 } },
    { type: 'upsert', entity: 'units', record: { ...cab, x: cab.x + 0.5 } },
  ],
}

const scenarios: [string, Snapshot, Op[]][] = [
  ['starter load, then refuse a second load', emptySnapshot(), [
    { type: 'loadStarter', data: starterSnapshot() },
    { type: 'loadStarter', data: starterSnapshot() },
  ]],
  ['quantity deltas and clamping', starterSnapshot(), [
    { type: 'adjust', id: 'ex-1', delta: -1 },
    { type: 'adjust', id: 'ex-1', delta: 5 },
    { type: 'adjust', id: 'ex-1', delta: -100 },
    { type: 'adjust', id: 'nope', delta: 1 },
  ]],
  ['create, update, stale update, bad parent', starterSnapshot(), [
    { type: 'upsert', entity: 'items', record: { id: 'n1', sectionId: 'amino-acids-s3', name: 'Alanine', quantity: 2, unit: 'bottles', category: 'Amino acid', notes: '', isExample: false } },
    { type: 'upsert', entity: 'units', record: { ...unit, x: 4.5, name: '' } },
    { type: 'upsert', entity: 'units', record: { ...unit, x: 9 } },
    { type: 'upsert', entity: 'sections', record: { id: 's-x', unitId: 'missing', kind: 'shelf', index: 9, label: 'X' } },
  ]],
  ['cascading deletes', starterSnapshot(), [
    { type: 'delete', entity: 'sections', id: 'amino-acids-s4' },
    { type: 'delete', entity: 'units', id: 'salts-buffers' },
    { type: 'delete', entity: 'rooms', id: 'microscopy' },
    { type: 'delete', entity: 'rooms', id: 'microscopy' },
  ]],
  ['room pieces, batches, deleting a room with its pieces', starterSnapshot(), [
    { type: 'upsert', entity: 'rooms', record: piece },
    grow,
    grow, // stale versions: the whole batch is refused
    { type: 'batch', ops: [{ type: 'loadStarter', data: starterSnapshot() }] },
    { type: 'delete', entity: 'rooms', id: 'microscopy' },
  ]],
]

describe('Code.gs applyOp matches src/data/ops.ts', () => {
  it.each(scenarios)('%s', (_name, start, ops) => {
    expect(runAll(gsApply, start, ops)).toEqual(runAll(applyOp, start, ops))
  })
})
