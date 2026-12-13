import { describe, expect, it } from 'vitest'
import { starterSnapshot } from '@/data/starter'
import { makeItem, type Snapshot } from '@/data/types'
import { planImport, type Cell } from './importItems'
import { placesOf } from './items'
import { isLabsuit, labsuitRows } from './labsuit'

const HEADER = ['Delete? (y/n)', 'SERIAL_NUMBER', 'NAME', 'PACK_SIZE', 'AMOUNT_IN_STOCK', 'In stock? (y/n)', 'LOCATION', 'SUB_LOCATION', 'MANUFACTURER', 'SUPPLIER', 'SUPPLY_DATE', 'CATALOG_NUMBER', 'PRICE', 'COMMENTS', 'LOT_NUMBER', 'URL1', 'URL2', 'CAS_NUMBER', 'OWNER', 'FORMULA', 'MW']
const row = (o: Record<string, Cell>): Cell[] => HEADER.map((h) => o[h] ?? '')

/** The starter layout plus the hood drawers and the "Unsorted" shelves the LabSuit mapping uses. */
function lab(): Snapshot {
  const db = starterSnapshot()
  const extra = [
    { unitId: 'salts-buffers', label: 'Unsorted (shelf not recorded)' },
    ...[1, 2, 3].flatMap((h) => [1, 2].map((d) => ({ unitId: `fume-hood-${h}`, label: `Solvent drawer ${d}` }))),
  ]
  db.sections.push(...extra.map((s, i) => ({ id: `x${i}`, kind: 'shelf' as const, index: 90 + i, version: 1, ...s })))
  return db
}

describe('LabSuit export', () => {
  const db = lab()
  const places = placesOf(db)
  const where = (sectionId: string | undefined) => (sectionId ? `${places.get(sectionId)?.unit.id} › ${places.get(sectionId)?.section.label}` : '')

  it('is recognised by its columns', () => {
    expect(isLabsuit([HEADER])).toBe(true)
    expect(isLabsuit([['Name', 'Location']])).toBe(false)
  })

  it('maps the columns, leaves out price and owner, and places the row', () => {
    const rows = [
      HEADER,
      row({ SERIAL_NUMBER: 'ch-0007', NAME: '^b-D-Gentiobiose, 98%', PACK_SIZE: '100g', AMOUNT_IN_STOCK: '2', 'In stock? (y/n)': 'Y', LOCATION: 'Cabinet', MANUFACTURER: 'Merck', SUPPLIER: 'Sigma-Aldrich', SUPPLY_DATE: '08-06-2023', CATALOG_NUMBER: 'G3126', PRICE: 'ILS 117.20', COMMENTS: 'Hygroscopic', URL1: 'www.example.com/p', CAS_NUMBER: '56-85-9', OWNER: 'someone@example.org', FORMULA: 'C5H10N2O3', MW: '146.14' }),
    ]
    const plan = planImport(labsuitRows(rows, db).rows, db, 'reagent')
    expect(plan.creates).toHaveLength(1)
    const c = plan.creates[0]
    expect(c).toMatchObject({ code: 'ch-0007', name: 'β-D-Gentiobiose, 98%', kind: 'reagent', quantity: 2, unit: 'bottles', containerSize: '100g', supplier: 'Sigma-Aldrich', catalogNo: 'G3126', cas: '56-85-9', receivedAt: '2023-06-08' })
    expect(c.notes).toBe('Hygroscopic\nC5H10N2O3 · MW 146.14\nMade by Merck')
    expect(c.links).toEqual([{ label: 'Product page', url: 'https://www.example.com/p' }])
    expect(where(c.sectionId)).toBe('salts-buffers › Unsorted (shelf not recorded)')
    expect(JSON.stringify(c)).not.toMatch(/ILS|someone@/)
  })

  it('shares the fume-hood rows out over the six solvent drawers, and counts blank amounts as 1 and out of stock as 0', () => {
    const rows = [HEADER, ...Array.from({ length: 12 }, (_, i) => row({ SERIAL_NUMBER: `ch-${i}`, NAME: `Solvent ${i}`, LOCATION: 'Chemical hood drawer', 'In stock? (y/n)': i === 1 ? 'N' : 'Y' }))]
    const plan = planImport(labsuitRows(rows, db).rows, db, 'reagent')
    const spots = plan.creates.map((c) => where(c.sectionId))
    expect(spots.slice(0, 2)).toEqual(['fume-hood-1 › Solvent drawer 1', 'fume-hood-1 › Solvent drawer 1'])
    expect(spots[11]).toBe('fume-hood-3 › Solvent drawer 2')
    expect(new Set(spots).size).toBe(6)
    expect(plan.creates[0].quantity).toBe(1)
    expect(plan.creates[1].quantity).toBe(0)
  })

  it('lists locations it has no place for', () => {
    const rows = [HEADER, row({ SERIAL_NUMBER: 'ch-1', NAME: 'X', LOCATION: 'Basement' })]
    expect(labsuitRows(rows, db).unknownPlaces).toEqual(['Basement'])
  })

  it('a later export updates items by serial number and leaves their shelf alone', () => {
    const moved = [...places.values()].find((p) => p.unit.id === 'glass-fridge')!.section.id
    const withItem: Snapshot = { ...db, items: [...db.items, makeItem({ id: 'i1', code: 'ch-0009', name: 'Pyruvic acid', quantity: 1, unit: 'bottles', sectionId: moved, kind: 'reagent', version: 3 })] }
    const rows = [HEADER, row({ SERIAL_NUMBER: 'ch-0009', NAME: 'Pyruvic acid', AMOUNT_IN_STOCK: '3', 'In stock? (y/n)': 'Y', LOCATION: 'Cabinet' })]
    const plan = planImport(labsuitRows(rows, withItem).rows, withItem, 'reagent')
    expect(plan.creates).toEqual([])
    expect(plan.updates).toHaveLength(1)
    expect(plan.updates[0]).toMatchObject({ id: 'i1', version: 3, quantity: 3 })
    expect(plan.updates[0].sectionId).toBeUndefined()
  })
})
