import type { Room, Section, Unit, UnitType } from '@/data/types'

export type Vec3 = [number, number, number]

export const WALL = 0.03 // carcass panel thickness (m)
const FUME_HOOD_BASE = 0.9 // solvent cabinet under the sash

export const TYPE_COLOR: Record<UnitType, string> = {
  cabinet: '#e9ecef',
  wall_cabinet: '#eef0f2',
  fridge: '#d6e8f7',
  freezer: '#bcd7f0',
  fume_hood: '#e2e5e9',
  drawer_unit: '#dde2e7',
  glovebox: '#d7e9e1',
  bench: '#9aa3ad',
  other: '#cfd4da',
}

export const TYPE_LABEL: Record<UnitType, string> = {
  cabinet: 'Cabinet',
  wall_cabinet: 'Wall cabinet',
  fridge: 'Fridge',
  freezer: 'Freezer',
  fume_hood: 'Fume hood',
  drawer_unit: 'Drawer unit',
  glovebox: 'Glovebox',
  bench: 'Bench (no storage)',
  other: 'Other (no storage)',
}

export const isStorage = (t: UnitType) => t !== 'bench' && t !== 'other'

const rad = (deg: number) => (deg * Math.PI) / 180

/** Unit centre on the floor, in world coordinates. */
export function unitBase(unit: Unit, room: Room): Vec3 {
  return [room.x + unit.x, 0, room.z + unit.z]
}

/** Direction the unit's front faces, in world coordinates. */
export function unitFront(unit: Unit): Vec3 {
  const t = rad(unit.rotation)
  return [Math.sin(t), 0, Math.cos(t)]
}

/** Local (unrotated, relative to the unit's floor centre) point -> world point. */
export function toWorld(unit: Unit, room: Room, local: Vec3): Vec3 {
  const t = rad(unit.rotation)
  const [bx, , bz] = unitBase(unit, room)
  const [lx, ly, lz] = local
  return [bx + lx * Math.cos(t) + lz * Math.sin(t), ly, bz - lx * Math.sin(t) + lz * Math.cos(t)]
}

export interface SlotLayout {
  section: Section
  center: Vec3 // local
  size: Vec3 // inner width, height, depth
}

/**
 * Where each shelf/drawer sits inside a unit. Shelves stack top to bottom by index; drawers sit
 * below the shelves (or fill the unit when it has no shelves). Fume hoods keep drawers in the base.
 */
export function slotLayout(unit: Unit, sections: Section[]): SlotLayout[] {
  if (!isStorage(unit.type)) return []
  const mine = sections.filter((s) => s.unitId === unit.id).sort((a, b) => a.index - b.index)
  const shelves = mine.filter((s) => s.kind === 'shelf')
  const drawers = mine.filter((s) => s.kind === 'drawer')
  const w = unit.width - 2 * WALL
  const d = unit.depth - 2 * WALL
  const top = unit.height - WALL
  const bottom = WALL

  let drawerTop = bottom
  if (drawers.length) {
    if (!shelves.length) drawerTop = top
    else if (unit.type === 'fume_hood') drawerTop = Math.min(FUME_HOOD_BASE, unit.height * 0.5)
    else drawerTop = bottom + Math.min((top - bottom) * 0.45, drawers.length * 0.25)
  }

  const out: SlotLayout[] = []
  const stack = (list: Section[], hi: number, lo: number) => {
    const h = (hi - lo) / list.length
    list.forEach((section, i) => {
      const y = hi - h * (i + 0.5)
      out.push({ section, center: [0, y, 0], size: [w, h, d] })
    })
  }
  if (shelves.length) stack(shelves, top, drawerTop)
  if (drawers.length) stack(drawers, drawerTop, bottom)
  return out
}

/** Bounding box of all rooms, for the overview camera. */
export function roomsBounds(rooms: Room[]) {
  if (rooms.length === 0) return { minX: 0, maxX: 10, minZ: 0, maxZ: 6 }
  return {
    minX: Math.min(...rooms.map((r) => r.x)),
    maxX: Math.max(...rooms.map((r) => r.x + r.width)),
    minZ: Math.min(...rooms.map((r) => r.z)),
    maxZ: Math.max(...rooms.map((r) => r.z + r.depth)),
  }
}

export const snap = (v: number, step = 0.1) => Math.round(v / step) * step
