import { describe, expect, it } from 'vitest'
import { normalize, search } from './search'
import { starterSnapshot } from '@/data/starter'

describe('normalize', () => {
  it('ignores case and accents', () => {
    expect(normalize('GLYCÏNE')).toBe('glycine')
  })
  it('strips Hebrew niqqud', () => {
    expect(normalize('גְּלִיצִין')).toBe('גליצין')
  })
})

describe('search', () => {
  const db = starterSnapshot()

  it('finds an item with its full location', () => {
    const [hit] = search(db, 'glycine')
    expect(hit.kind).toBe('item')
    expect(hit.path).toBe('Main lab › Amino & hydroxy acids cupboard + desiccators › Cupboard shelf 1')
  })

  it('requires every word and matches across name and location', () => {
    const hits = search(db, 'tips microscopy')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((h) => h.kind === 'unit' || h.room.id === 'microscopy')).toBe(true)
    expect(search(db, 'glycine freezer')).toHaveLength(0)
  })

  it('ranks items whose name contains the word above location-only matches', () => {
    const names = search(db, 'acid').flatMap((h) => (h.kind === 'item' ? [h.item.name] : []))
    expect(names.slice(0, 2)).toEqual(['Glycolic acid', 'Lactic acid'])
    expect(names).toContain('Glycine') // matched through "Amino & hydroxy acids cabinet"
  })

  it('also returns storage units by name, but never benches', () => {
    expect(search(db, 'cryocube').some((h) => h.kind === 'unit' && h.unit.id === 'cryocube')).toBe(true)
    expect(search(db, 'bench').every((h) => h.kind !== 'unit' || h.unit.type !== 'bench')).toBe(true)
  })

  it('returns nothing for an empty query', () => {
    expect(search(db, '   ')).toEqual([])
  })
})
