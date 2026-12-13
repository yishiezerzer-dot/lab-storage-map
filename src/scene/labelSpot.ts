// Where a room's name can lie on its floor: the largest free patch of floor (not under any cabinet,
// bench or wall) that fits the text, preferring the middle of the room. Pure, so it can be tested.
import type { Rect } from './geometry'

export interface Spot {
  cx: number
  cz: number
  /** Text height on the floor (m); its width is height × aspect. */
  h: number
}

const MIN_H = 0.2
const MAX_H = 0.6
const PAD = 0.12 // clear floor kept around the text
const STEP = 0.2

/**
 * @param rooms the room's floor rectangles (world)
 * @param blocked footprints of everything standing in or over it (world, axis-aligned)
 * @param aspect text width / height
 * @param alongZ true when the text runs along z (the camera looks along x)
 */
export function labelSpot(rooms: Rect[], blocked: Rect[], aspect: number, alongZ = false): Spot | null {
  if (!rooms.length) return null
  // Work as if the text runs along x; swap axes for the other direction.
  const sw = (r: Rect): Rect => (alongZ ? { x: r.z, z: r.x, w: r.d, d: r.w } : r)
  const R = rooms.map(sw)
  const B = blocked.map(sw)

  const onFloor = (x: number, z: number) => R.some((r) => x >= r.x - 1e-6 && x <= r.x + r.w + 1e-6 && z >= r.z - 1e-6 && z <= r.z + r.d + 1e-6)
  const fits = (cx: number, cz: number, h: number) => {
    const w = h * aspect + 2 * PAD
    const d = h + 2 * PAD
    const x0 = cx - w / 2
    const z0 = cz - d / 2
    if (B.some((b) => b.x < x0 + w && b.x + b.w > x0 && b.z < z0 + d && b.z + b.d > z0)) return false
    // The whole patch must be floor: test a grid of points over it (rooms are joined rectangles).
    const nx = Math.max(2, Math.ceil(w / 0.1))
    const nz = Math.max(2, Math.ceil(d / 0.1))
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (!onFloor(x0 + (w * i) / nx, z0 + (d * j) / nz)) return false
    return true
  }

  // Middle of the room's area, to break ties toward it.
  let area = 0
  let mx = 0
  let mz = 0
  for (const r of R) {
    const a = r.w * r.d
    area += a
    mx += (r.x + r.w / 2) * a
    mz += (r.z + r.d / 2) * a
  }
  mx /= area
  mz /= area

  let best: (Spot & { dist: number }) | null = null
  for (const r of R) {
    for (let x = r.x + STEP / 2; x < r.x + r.w; x += STEP) {
      for (let z = r.z + STEP / 2; z < r.z + r.d; z += STEP) {
        if (!fits(x, z, MIN_H)) continue
        let lo = MIN_H
        let hi = MAX_H
        if (fits(x, z, hi)) lo = hi
        else
          for (let k = 0; k < 7; k++) {
            const m = (lo + hi) / 2
            if (fits(x, z, m)) lo = m
            else hi = m
          }
        const dist = Math.hypot(x - mx, z - mz)
        // Bigger wins; among nearly equal sizes, the one nearer the middle.
        if (!best || lo > best.h + 0.02 || (lo > best.h - 0.02 && dist < best.dist)) best = { cx: x, cz: z, h: lo, dist }
      }
    }
  }
  if (!best) return null
  return alongZ ? { cx: best.cz, cz: best.cx, h: best.h } : { cx: best.cx, cz: best.cz, h: best.h }
}
