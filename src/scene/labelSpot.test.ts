import { describe, expect, it } from 'vitest'
import { labelSpot } from './labelSpot'

describe('labelSpot', () => {
  it('uses the free middle of an empty room, at the largest size', () => {
    const s = labelSpot([{ x: 0, z: 0, w: 8, d: 4 }], [], 4)!
    expect(s.h).toBe(0.6)
    expect(Math.abs(s.cx - 4)).toBeLessThan(0.25)
    expect(Math.abs(s.cz - 2)).toBeLessThan(0.25)
  })

  it('keeps clear of what stands on the floor', () => {
    // A bench across the middle leaves strips above and below it.
    const s = labelSpot([{ x: 0, z: 0, w: 8, d: 4 }], [{ x: 0, z: 1.5, w: 8, d: 1 }], 4)!
    const top = s.cz - s.h / 2
    const bottom = s.cz + s.h / 2
    expect(bottom <= 1.5 || top >= 2.5).toBe(true)
  })

  it('stays on the floor of joined pieces and never spans the gap between them', () => {
    // An L: a long strip plus a square below its left end.
    const s = labelSpot(
      [
        { x: 0, z: 0, w: 6, d: 1 },
        { x: 0, z: 1, w: 2, d: 2 },
      ],
      [],
      3,
    )!
    const w = s.h * 3
    const inStrip = s.cz - s.h / 2 >= 0 && s.cz + s.h / 2 <= 1
    const inSquare = s.cx - w / 2 >= 0 && s.cx + w / 2 <= 2 && s.cz - s.h / 2 >= 0
    expect(inStrip || inSquare).toBe(true)
  })

  it('turns with the text: a tall narrow room fits only text running along it', () => {
    const rooms = [{ x: 0, z: 0, w: 1, d: 6 }]
    expect(labelSpot(rooms, [], 5)).toBeNull()
    expect(labelSpot(rooms, [], 5, true)!.h).toBeGreaterThan(0.15)
  })

  it('gives up when the floor is full', () => {
    expect(labelSpot([{ x: 0, z: 0, w: 3, d: 3 }], [{ x: 0, z: 0, w: 3, d: 3 }], 3)).toBeNull()
  })
})
