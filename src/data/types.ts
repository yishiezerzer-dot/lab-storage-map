// Shapes of the four Sheet tabs. Column names in the Sheet match these keys 1:1.

export type UnitType =
  | 'cabinet'
  | 'wall_cabinet'
  | 'fridge'
  | 'freezer'
  | 'fume_hood'
  | 'drawer_unit'
  | 'glovebox'
  | 'bench'
  | 'instrument'
  | 'wall'
  | 'other'

export const UNIT_TYPES: UnitType[] = [
  'cabinet',
  'wall_cabinet',
  'fridge',
  'freezer',
  'fume_hood',
  'drawer_unit',
  'glovebox',
  'bench',
  'instrument',
  'wall',
  'other',
]

/** Types that hold inventory (clickable, have shelves/drawers). */
export const STORAGE_TYPES: UnitType[] = UNIT_TYPES.filter((t) => t !== 'bench' && t !== 'instrument' && t !== 'wall' && t !== 'other')

export type Rotation = 0 | 90 | 180 | 270

/** World metres. x runs down the corridor from the main entrance, z across it. (x, z) is the room's corner. */
export interface Room {
  id: string
  name: string
  x: number
  z: number
  width: number // along x
  depth: number // along z
  color: string
  /** '' for a room. Otherwise the id of the room this rectangle extends (L/T shapes); x, z are then
   *  relative to that room's corner, so moving the room moves its whole shape. */
  partOf: string
  version: number
}

/** (x, z) is the unit's centre, relative to its room's corner. At rotation 0 the front faces +z. */
export interface Unit {
  id: string
  roomId: string
  name: string
  type: UnitType
  x: number
  z: number
  rotation: Rotation
  width: number
  depth: number
  height: number
  version: number
}

export type SectionKind = 'shelf' | 'drawer'

export interface Section {
  id: string
  unitId: string
  kind: SectionKind
  index: number // 1 = top shelf / top drawer
  label: string
  version: number
}

export interface Item {
  id: string
  sectionId: string
  name: string
  quantity: number
  unit: string
  category: string
  notes: string
  isExample: boolean
  updatedBy: string
  updatedAt: string
  version: number
}

export interface Snapshot {
  rooms: Room[]
  units: Unit[]
  sections: Section[]
  items: Item[]
}

export type Entity = keyof Snapshot

export interface LogEntry {
  timestamp: string
  who: string
  action: string
  entity: string
  entityId: string
  details: string
}

export const emptySnapshot = (): Snapshot => ({ rooms: [], units: [], sections: [], items: [] })

export const isEmptySnapshot = (s: Snapshot) =>
  s.rooms.length === 0 && s.units.length === 0 && s.sections.length === 0 && s.items.length === 0
