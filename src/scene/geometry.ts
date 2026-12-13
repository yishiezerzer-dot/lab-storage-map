import type { Room, Section, Unit, UnitType } from '@/data/types'

export type Vec3 = [number, number, number]

export const WALL = 0.03 // carcass panel thickness (m)
const FUME_HOOD_BASE = 0.9 // solvent cabinet under the sash

export const TYPE_LABEL: Record<UnitType, string> = {
  cabinet: 'Cabinet',
  wall_cabinet: 'Wall cabinet',
  fridge: 'Fridge',
  freezer: 'Freezer',
  fume_hood: 'Fume hood',
  drawer_unit: 'Drawer unit',
  glovebox: 'Glovebox',
  bench: 'Bench (no storage)',
  instrument: 'Instrument on a bench (no storage)',
  wall: 'Wall',
  other: 'Other (no storage)',
}

export const isStorage = (t: UnitType) => t !== 'bench' && t !== 'instrument' && t !== 'wall' && t !== 'other'

const rad = (deg: number) => (deg * Math.PI) / 180

/** Unit centre on the floor, in world coordinates. */
/** Wall cabinets hang above the benches and instruments sit on a bench top; the rest stands on the floor. */
export const WALL_CABINET_BASE = 1.7
export const BENCH_TOP = 0.95
export const unitElevation = (unit: Unit) =>
  unit.type === 'wall_cabinet' ? WALL_CABINET_BASE : unit.type === 'instrument' ? BENCH_TOP : 0

export function unitBase(unit: Unit, room: Room): Vec3 {
  return [room.x + unit.x, unitElevation(unit), room.z + unit.z]
}

/** Direction the unit's front faces, in world coordinates. */
export function unitFront(unit: Unit): Vec3 {
  const t = rad(unit.rotation)
  return [Math.sin(t), 0, Math.cos(t)]
}

/** Local (unrotated, relative to the unit's floor centre) point -> world point. */
export function toWorld(unit: Unit, room: Room, local: Vec3): Vec3 {
  const t = rad(unit.rotation)
  const [bx, by, bz] = unitBase(unit, room)
  const [lx, ly, lz] = local
  return [bx + lx * Math.cos(t) + lz * Math.sin(t), by + ly, bz - lx * Math.sin(t) + lz * Math.cos(t)]
}

export interface SlotLayout {
  section: Section
  center: Vec3 // local
  size: Vec3 // inner width, height, depth
  /** A drawer behind the unit's doors (a freezer rack), not a drawer front on the outside. */
  inner: boolean
}

/**
 * Where each shelf/drawer sits inside a unit. Shelves stack top to bottom by index; drawers sit
 * below the shelves (or fill the unit when it has no shelves). Fume hoods keep drawers in the base.
 * Drawers listed before the shelves are racks behind the doors, above the shelves (a −80 freezer).
 * Sections with a column split their band into side-by-side columns, each stacked on its own.
 */
/** Gap between side-by-side columns (the divider panel). */
export const DIVIDER = 0.02

/** Sections grouped by column, left to right; each column keeps index order. */
function columns(list: Section[]): Section[][] {
  const by = new Map<number, Section[]>()
  for (const s of list) {
    const c = s.column ?? 1
    by.set(c, [...(by.get(c) ?? []), s])
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])
}

export function slotLayout(unit: Unit, sections: Section[]): SlotLayout[] {
  if (!isStorage(unit.type)) return []
  const mine = sections.filter((s) => s.unitId === unit.id).sort((a, b) => a.index - b.index)
  const shelves = mine.filter((s) => s.kind === 'shelf')
  const drawers = mine.filter((s) => s.kind === 'drawer')
  const w = unit.width - 2 * WALL
  const d = unit.depth - 2 * WALL
  // A freezer with doors keeps its contents below the control panel.
  const top = unit.type === 'freezer' && shelves.length ? unit.height - 0.42 : unit.height - WALL
  const bottom = WALL

  const rows = Math.max(0, ...columns(drawers).map((c) => c.length))
  const inner = drawers.length > 0 && shelves.length > 0 && drawers[0].index < shelves[0].index

  const out: SlotLayout[] = []
  const stack = (list: Section[], hi: number, lo: number) => {
    const cols = columns(list)
    const cw = w / cols.length
    cols.forEach((col, ci) => {
      const h = (hi - lo) / col.length
      col.forEach((section, i) => {
        const y = hi - h * (i + 0.5)
        const isInner = inner && section.kind === 'drawer'
        out.push({ section, center: [-w / 2 + cw * (ci + 0.5), y, 0], size: [cols.length > 1 ? cw - DIVIDER : cw, h, d], inner: isInner })
      })
    })
  }
  if (inner) {
    // Racks of drawers on top, the shelves below them.
    const split = top - Math.min((top - bottom) * 0.6, rows * 0.25)
    stack(drawers, top, split)
    stack(shelves, split, bottom)
    return out
  }
  let drawerTop = bottom
  if (drawers.length) {
    if (!shelves.length) drawerTop = top
    else if (unit.type === 'fume_hood') drawerTop = Math.min(FUME_HOOD_BASE, unit.height * 0.5)
    else drawerTop = bottom + Math.min((top - bottom) * 0.45, rows * 0.25)
  }
  if (shelves.length) stack(shelves, top, drawerTop)
  if (drawers.length) stack(drawers, drawerTop, bottom)
  return out
}

/** Bounding box of all rooms, for the overview camera. */
export interface Rect {
  x: number
  z: number
  w: number
  d: number
}

/** World rectangle of a room, or of an extra piece (whose x, z are relative to its room). */
export function roomRect(room: Room, parent?: Room): Rect {
  const ox = room.partOf && parent ? parent.x : 0
  const oz = room.partOf && parent ? parent.z : 0
  return { x: ox + room.x, z: oz + room.z, w: room.width, d: room.depth }
}

export function worldRects(rooms: Room[]): Rect[] {
  const byId = new Map(rooms.map((r) => [r.id, r]))
  return rooms.map((r) => roomRect(r, byId.get(r.partOf)))
}

export function roomsBounds(rooms: Room[]) {
  if (rooms.length === 0) return { minX: 0, maxX: 10, minZ: 0, maxZ: 6 }
  const rects = worldRects(rooms)
  return {
    minX: Math.min(...rects.map((r) => r.x)),
    maxX: Math.max(...rects.map((r) => r.x + r.w)),
    minZ: Math.min(...rects.map((r) => r.z)),
    maxZ: Math.max(...rects.map((r) => r.z + r.d)),
  }
}

/** Wall segments [x1, z1, x2, z2] along the outline of joined rectangles: no walls where pieces meet. */
export function outlineWalls(rects: Rect[]): [number, number, number, number][] {
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6
  const uniq = (vs: number[]) => [...new Set(vs.map(r6))].sort((a, b) => a - b)
  const inside = (px: number, pz: number) => rects.some((r) => px > r.x && px < r.x + r.w && pz > r.z && pz < r.z + r.d)
  const xs = uniq(rects.flatMap((r) => [r.x, r.x + r.w]))
  const zs = uniq(rects.flatMap((r) => [r.z, r.z + r.d]))
  const e = 1e-4
  const out: [number, number, number, number][] = []
  const add = (seg: [number, number, number, number]) => {
    const last = out[out.length - 1]
    // Join with the previous segment when it continues it in a straight line.
    if (last && last[2] === seg[0] && last[3] === seg[1] && (last[1] === seg[3] || last[0] === seg[2])) {
      last[2] = seg[2]
      last[3] = seg[3]
    } else out.push(seg)
  }
  for (const z of zs)
    for (let i = 0; i < xs.length - 1; i++) {
      const m = (xs[i] + xs[i + 1]) / 2
      if (inside(m, z - e) !== inside(m, z + e)) add([xs[i], z, xs[i + 1], z])
    }
  for (const x of xs)
    for (let i = 0; i < zs.length - 1; i++) {
      const m = (zs[i] + zs[i + 1]) / 2
      if (inside(x - e, m) !== inside(x + e, m)) add([x, zs[i], x, zs[i + 1]])
    }
  return out
}

export const snap = (v: number, step = 0.1) => Math.round(v / step) * step

/** What a unit covers on the floor, seen from above (world, axis-aligned; rotations are 90° steps). */
export function unitFootprint(unit: Unit, room: Room): Rect {
  const [cx, , cz] = unitBase(unit, room)
  const turned = unit.rotation % 180 !== 0
  const w = turned ? unit.depth : unit.width
  const d = turned ? unit.width : unit.depth
  return { x: cx - w / 2, z: cz - d / 2, w, d }
}
