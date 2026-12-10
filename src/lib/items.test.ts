import { describe, expect, it } from 'vitest'
import { starterSnapshot } from '@/data/starter'
import { makeItem } from '@/data/types'
import { itemRows } from './exportItems'
import {
  activeFilterCount,
  filterItems,
  filtersFromParams,
  filtersToParams,
  fmtAmount,
  isExpired,
  isLow,
  isOld,
  NO_FILTERS,
  placeOptions,
  placesOf,
  sortItems,
} from './items'

const db = starterSnapshot()
const places = placesOf(db)
const names = (items: { name: string }[]) => items.map((i) => i.name)

describe('places', () => {
  it('know the room, cabinet and shelf of every section', () => {
    const glycine = db.items.find((i) => i.name === 'Glycine')!
    expect(places.get(glycine.sectionId)?.path).toMatch(/^Main lab › Amino .* › /)
  })

  it('the where-filter lists rooms, then only the cabinets that have shelves', () => {
    const opts = placeOptions(db)
    expect(opts[0].depth).toBe(0)
    const unitIds = opts.filter((o) => o.depth === 1).map((o) => o.value.slice(5))
    expect(unitIds.every((id) => db.sections.some((s) => s.unitId === id))).toBe(true)
  })
})

describe('warnings', () => {
  it('low stock only below a minimum that was set', () => {
    expect(isLow(makeItem({ id: 'a', quantity: 1, minQuantity: 2 }))).toBe(true)
    expect(isLow(makeItem({ id: 'a', quantity: 2, minQuantity: 2 }))).toBe(false)
    expect(isLow(makeItem({ id: 'a', quantity: 0, minQuantity: 0 }))).toBe(false)
  })

  it('expired after the expiry date; old when opened more than N months ago', () => {
    expect(isExpired(makeItem({ id: 'a', expiresAt: '2026-12-09' }), '2026-12-10')).toBe(true)
    expect(isExpired(makeItem({ id: 'a', expiresAt: '2026-12-10' }), '2026-12-10')).toBe(false)
    expect(isOld(makeItem({ id: 'a', openedAt: '2025-12-09' }), 12, '2026-12-10')).toBe(true)
    expect(isOld(makeItem({ id: 'a', openedAt: '2025-12-11' }), 12, '2026-12-10')).toBe(false)
    expect(isOld(makeItem({ id: 'a' }), 12, '2026-12-10')).toBe(false)
  })

  it('amounts read naturally', () => {
    expect(fmtAmount(2, 'bottles')).toBe('2 bottles')
    expect(fmtAmount(0.1 + 0.2, 'g')).toBe('0.3 g')
    expect(fmtAmount(5, '')).toBe('5')
    expect(fmtAmount(1, 'bottles')).toBe('1 bottle')
    expect(fmtAmount(1, 'boxes')).toBe('1 box')
    expect(fmtAmount(1, 'g')).toBe('1 g')
    expect(fmtAmount(0.5, 'bottles')).toBe('0.5 bottles')
  })
})

describe('filters', () => {
  it('search matches names, synonyms, CAS, notes and the location, ignoring accents and case', () => {
    const items = [...db.items, makeItem({ id: 'x', name: 'Ácido láctico', synonyms: ['Milchsäure'], kind: 'reagent' })]
    const by = (q: string) => names(filterItems(items, 'reagent', { ...NO_FILTERS, q }, places))
    expect(by('glycine')).toEqual(['Glycine'])
    expect(by('56-40-6')).toEqual(['Glycine'])
    expect(by('acido lactico')).toEqual(['Ácido láctico'])
    expect(by('milchsaure')).toEqual(['Ácido láctico'])
    expect(by('fume hood methanol')).toEqual(['Methanol'])
  })

  it('reagents and products are separate lists', () => {
    expect(names(filterItems(db.items, 'product', NO_FILTERS, places))).toEqual(['Gly-Gly dipeptide (made in the lab)'])
    expect(filterItems(db.items, 'reagent', NO_FILTERS, places).some((i) => i.kind === 'product')).toBe(false)
  })

  it('category, low stock, private/lab, room, cabinet and no-location filters', () => {
    const items = [
      ...db.items,
      makeItem({ id: 'p', name: 'Secret', private: true, owner: 'u1' }),
      makeItem({ id: 'n', name: 'Nowhere', sectionId: '' }),
    ]
    const f = (over: Partial<typeof NO_FILTERS>) => names(filterItems(items, 'reagent', { ...NO_FILTERS, ...over }, places))
    expect(f({ category: 'Hydroxy acid' })).toEqual(['Glycolic acid', 'Lactic acid'])
    expect(f({ low: true }).sort()).toEqual(['Glycine', 'Pipette tips 1000 µL'])
    expect(f({ visibility: 'private' })).toEqual(['Secret'])
    expect(f({ visibility: 'lab' })).not.toContain('Secret')
    expect(f({ owner: 'u1' })).toEqual(['Secret'])
    expect(f({ place: 'none' }).sort()).toEqual(['Nowhere', 'Secret'])
    expect(f({ place: 'unit:fume-hood-1' })).toEqual(['Methanol', 'Dichloromethane'])
    const room3 = f({ place: 'room:' + places.get('lcms-cabinet-1-s2')!.room.id })
    expect(room3).toContain('C18 column')
    expect(room3).not.toContain('Glycine')
  })

  it('round-trip through the page address, and count the active ones', () => {
    const f = { ...NO_FILTERS, q: 'gly', category: 'Amino acid', low: true, visibility: 'lab' as const }
    const p = filtersToParams(f, new URLSearchParams('sort=name'))
    expect(p.get('sort')).toBe('name')
    expect(p.has('tag')).toBe(false)
    expect(filtersFromParams(p)).toEqual(f)
    expect(activeFilterCount(f)).toBe(3)
  })
})

describe('sorting', () => {
  it('by amount puts low stock first; by location puts items without one last', () => {
    const items = [makeItem({ id: 'n', name: 'A nowhere', sectionId: '' }), ...db.items.filter((i) => i.kind === 'reagent')]
    expect(sortItems(items, 'amount', places).slice(0, 2).map((i) => i.name).sort()).toEqual(['Glycine', 'Pipette tips 1000 µL'])
    expect(sortItems(items, 'place', places).at(-1)!.name).toBe('A nowhere')
  })
})

describe('Excel export', () => {
  it('one header row and one row per item, with the location written out', () => {
    const glycine = db.items.find((i) => i.name === 'Glycine')!
    const rows = itemRows([glycine, makeItem({ id: 'n', name: 'Nowhere', tags: ['a', 'b'] })], places)
    expect(rows).toHaveLength(3)
    const col = (h: string) => rows[0].indexOf(h)
    expect(rows[1][col('Amount')]).toBe(2)
    expect(rows[1][col('CAS')]).toBe('56-40-6')
    expect(String(rows[1][col('Location')])).toMatch(/Amino/)
    expect(rows[2][col('Location')]).toBe('No location yet')
    expect(rows[2][col('Tags')]).toBe('a, b')
  })
})
