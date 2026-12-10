import { describe, expect, it } from 'vitest'
import { applyOp } from '@/data/ops'
import { starterSnapshot } from '@/data/starter'
import { emptySnapshot, DEFAULT_SETTINGS, makeItem } from '@/data/types'
import { itemRows } from './exportItems'
import { importOps, makeBackup, planImport, readBackup, restoreData, type Cell } from './importItems'
import { placesOf } from './items'

const db = starterSnapshot()
const actor = { uid: 'u1', name: 'Dana' }

describe('import from a spreadsheet', () => {
  it('the app’s own export imported back changes nothing', () => {
    const plan = planImport(itemRows(db.items, placesOf(db)), db, 'reagent')
    expect(plan.creates).toEqual([])
    expect(plan.updates).toEqual([])
    expect(plan.skipped).toEqual([])
    expect(plan.warnings).toEqual([])
  })

  it('an edited export updates only what changed', () => {
    const rows = itemRows(db.items, placesOf(db)) as Cell[][]
    const header = rows[0] as string[]
    const glycine = rows.findIndex((r) => r[0] === 'Glycine')
    rows[glycine][header.indexOf('Amount')] = 7
    rows[glycine][header.indexOf('Notes')] = 'New bottle'
    const plan = planImport(rows, db, 'reagent')
    const g = db.items.find((i) => i.name === 'Glycine')!
    expect(plan.updates).toEqual([{ id: g.id, version: g.version, quantity: 7, notes: 'New bottle' }])
    expect(plan.creates).toEqual([])
  })

  it('reads a list in another shape: other header names, dd/mm/yyyy dates, unknown places', () => {
    const glycinePlace = placesOf(db).get(db.items.find((i) => i.name === 'Glycine')!.sectionId)!.path
    const rows: Cell[][] = [
      ['Compound', 'CAS No', 'Qty', 'Units', 'Expiry', 'Where', 'Supplier ref'],
      ['Ethanol absolute', '64-17-5', 2, 'L', '31/12/2027', glycinePlace.toUpperCase(), 'x'],
      ['Acetone', '', 'lots', 'L', 'soon', 'Garage', ''],
      [null, null, null, null, null, null, null],
      [null, '7647-14-5', 1, 'kg', '', '', ''],
    ]
    const plan = planImport(rows, db, 'reagent')
    expect(plan.creates).toHaveLength(2)
    expect(plan.creates[0]).toMatchObject({ name: 'Ethanol absolute', cas: '64-17-5', quantity: 2, unit: 'L', expiresAt: '2027-12-31', kind: 'reagent' })
    expect(plan.creates[0].sectionId).toBeTruthy()
    expect(plan.creates[1]).toMatchObject({ name: 'Acetone', sectionId: '' })
    expect(plan.warnings.map((w) => w.row)).toEqual([3, 3, 3])
    expect(plan.skipped).toEqual([{ row: 5, reason: 'No name' }])
    expect(plan.ignoredColumns).toEqual(['Supplier ref'])
  })

  it('needs a Name column', () => {
    const plan = planImport([['CAS'], ['64-17-5']], db, 'reagent')
    expect(plan.creates).toEqual([])
    expect(plan.skipped[0].reason).toMatch(/Name/)
  })

  it('saves in batches that the app can apply', () => {
    const rows: Cell[][] = [['Name', 'Kind'], ...Array.from({ length: 90 }, (_, i) => [`Compound ${i}`, 'product'])]
    const ops = importOps(planImport(rows, db, 'reagent'))
    expect(ops).toHaveLength(3)
    let next = db
    for (const op of ops) next = applyOp(next, op, actor, '2026-12-10T10:00:00Z').db
    expect(next.items.filter((i) => i.name.startsWith('Compound ') && i.kind === 'product')).toHaveLength(90)
  })
})

describe('full download (backup)', () => {
  it('reads back what it wrote, and refuses other files', () => {
    const b = makeBackup(db, DEFAULT_SETTINGS)
    expect(readBackup(JSON.stringify(b)).data.items).toHaveLength(db.items.length)
    expect(() => readBackup('{"hello":1}')).toThrow(/not a backup/)
    expect(() => readBackup('not json')).toThrow(/not a backup/)
  })

  it('restores only into an empty database, leaving out other people’s private items', () => {
    const data = { ...db, items: [...db.items, makeItem({ id: 'p1', name: 'Mine', private: true, owner: 'u1' }), makeItem({ id: 'p2', name: 'Theirs', private: true, owner: 'u2' })] }
    const b = makeBackup(data, DEFAULT_SETTINGS)
    expect(restoreData(b, db, 'u1')).toHaveProperty('problem')
    const r = restoreData(b, emptySnapshot(), 'u1')
    if ('problem' in r) throw new Error(r.problem)
    expect(r.leftOut).toBe(1)
    expect(r.data.items.some((i) => i.id === 'p1')).toBe(true)
    expect(r.data.items.some((i) => i.id === 'p2')).toBe(false)
  })
})
