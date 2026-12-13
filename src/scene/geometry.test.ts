import { describe, expect, it } from 'vitest'
import { outlineWalls, roomsBounds, slotLayout } from './geometry'
import type { Room, Section, Unit } from '@/data/types'

const len = (w: number[][]) => w.reduce((s, [x1, z1, x2, z2]) => s + Math.abs(x2 - x1) + Math.abs(z2 - z1), 0)

describe('outlineWalls', () => {
  it('draws the four sides of a single rectangle', () => {
    const walls = outlineWalls([{ x: 0, z: 0, w: 4, d: 2 }])
    expect(walls).toHaveLength(4)
    expect(len(walls)).toBe(12)
  })

  it('leaves no wall where two pieces meet (L shape has 6 sides)', () => {
    const walls = outlineWalls([
      { x: 0, z: 0, w: 4, d: 2 },
      { x: 0, z: 2, w: 2, d: 2 },
    ])
    expect(walls).toHaveLength(6)
    expect(len(walls)).toBe(16) // perimeter of the L, not 12 + 8
  })

  it('handles overlapping pieces', () => {
    const walls = outlineWalls([
      { x: 0, z: 0, w: 3, d: 3 },
      { x: 1, z: 1, w: 3, d: 3 },
    ])
    expect(len(walls)).toBe(16)
  })
})

describe('roomsBounds', () => {
  it('places pieces relative to their room', () => {
    const base = { color: '', version: 1, name: '' }
    const rooms: Room[] = [
      { ...base, id: 'a', x: 10, z: 0, width: 2, depth: 2, partOf: '' },
      { ...base, id: 'p', x: 0, z: 2, width: 1, depth: 3, partOf: 'a' },
    ]
    expect(roomsBounds(rooms)).toEqual({ minX: 10, maxX: 12, minZ: 0, maxZ: 5 })
  })
})

describe('slotLayout', () => {
  const unit = (type: Unit['type']): Unit => ({ id: 'u', roomId: 'r', name: '', type, x: 0, z: 0, rotation: 0, width: 1.2, depth: 0.7, height: 2, version: 1 })
  const sec = (index: number, kind: Section['kind'], column?: number): Section => ({ id: 's' + index, unitId: 'u', kind, index, label: '', version: 1, column })

  it('puts left and right columns side by side, each stacked on its own', () => {
    const secs = [1, 2, 3].map((i) => sec(i, 'shelf', 1)).concat([4, 5].map((i) => sec(i, 'shelf', 2)))
    const out = slotLayout(unit('cabinet'), secs)
    const left = out.filter((s) => s.section.column === 1)
    const right = out.filter((s) => s.section.column === 2)
    expect(left.every((s) => s.center[0] < 0)).toBe(true)
    expect(right.every((s) => s.center[0] > 0)).toBe(true)
    expect(left[0].size[1]).toBeCloseTo((right[0].size[1] * 2) / 3)
  })

  it('keeps drawers listed before the shelves inside, on top', () => {
    const secs = [sec(1, 'drawer', 1), sec(2, 'drawer', 2), sec(3, 'shelf')]
    const out = slotLayout(unit('freezer'), secs)
    const drawer = out.find((s) => s.section.kind === 'drawer')!
    const shelf = out.find((s) => s.section.kind === 'shelf')!
    expect(drawer.inner).toBe(true)
    expect(drawer.center[1]).toBeGreaterThan(shelf.center[1])
  })

  it('leaves single-column units as before (drawers outside, below the shelves)', () => {
    const out = slotLayout(unit('cabinet'), [sec(1, 'shelf'), sec(2, 'drawer')])
    expect(out.map((s) => [s.center[0], s.inner])).toEqual([[0, false], [0, false]])
    expect(out[0].center[1]).toBeGreaterThan(out[1].center[1])
  })
})
