import { describe, expect, it } from 'vitest'
import { outlineWalls, roomsBounds } from './geometry'
import type { Room } from '@/data/types'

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
