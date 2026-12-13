// The data the app works on. In Firestore it is stored bundled (see bundles.ts); in memory it is one Snapshot.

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
  /** Side-by-side columns, 1 = leftmost as you face the unit (left/right halves, freezer racks). Missing = 1. */
  column?: number
  version: number
}

export type ItemKind = 'reagent' | 'product'

/** A link to a file kept elsewhere (Google Drive spectra, safety sheets…). */
export interface ItemLink {
  label: string
  url: string
}

/** A reagent (bought or given) or a product (made in the lab). */
export interface Item {
  id: string
  kind: ItemKind
  /** Shelf or drawer it sits on; '' = no location yet. */
  sectionId: string
  name: string
  synonyms: string[]
  /** Lab code / label on the bottle. */
  code: string
  cas: string
  pubchemCid: string
  smiles: string
  molfile: string
  category: string
  supplier: string
  catalogNo: string
  lot: string
  purity: string
  hazard: string
  containerSize: string
  quantity: number
  unit: string
  /** Low-stock warning below this amount; 0 = no warning. */
  minQuantity: number
  receivedAt: string
  openedAt: string
  expiresAt: string
  /** Private items are seen only by their owner, everywhere in the app. */
  private: boolean
  /** User id of the person the item belongs to (its creator unless handed over). */
  owner: string
  ownerName: string
  tags: string[]
  project: string
  notes: string
  links: ItemLink[]
  photoId: string
  isExample: boolean
  createdBy: string
  createdAt: string
  updatedBy: string
  updatedAt: string
  version: number
}

export type ReorderStatus = 'needed' | 'ordered' | 'arrived'

/** "We need more X": anyone signed in adds one; it moves from needed to ordered to arrived. */
export interface ReorderRequest {
  id: string
  name: string
  /** The item it refers to, if any. */
  itemId: string
  amount: string
  note: string
  status: ReorderStatus
  requestedBy: string
  requestedAt: string
  updatedBy: string
  updatedAt: string
  version: number
}

export interface Snapshot {
  rooms: Room[]
  units: Unit[]
  sections: Section[]
  items: Item[]
  reorder: ReorderRequest[]
}

export type Entity = keyof Snapshot

/** The person making a change. uid is the sign-in account id. */
export interface Actor {
  uid: string
  name: string
}

export type ActivityAction = 'create' | 'update' | 'delete' | 'move' | 'use' | 'adjust' | 'loadStarter'

/** One line of the change feed: who did what, when, to which thing. */
export interface ActivityEntry {
  id: string
  at: string
  uid: string
  who: string
  action: ActivityAction
  entity: Entity | 'all'
  entityId: string
  /** Name of the thing changed, as it was at the time. */
  name: string
  details: string
  /** Changes to a private item are seen only by its owner. */
  private: boolean
  owner: string
}

export const ENTITIES: Entity[] = ['rooms', 'units', 'sections', 'items', 'reorder']

export const emptySnapshot = (): Snapshot => ({ rooms: [], units: [], sections: [], items: [], reorder: [] })

export const isEmptySnapshot = (s: Snapshot) => ENTITIES.every((e) => s[e].length === 0)

/** A complete item from a partial one: every field has a value (Firestore rejects undefined). */
export function makeItem(p: Partial<Item> & { id: string }): Item {
  return {
    kind: 'reagent',
    sectionId: '',
    name: '',
    synonyms: [],
    code: '',
    cas: '',
    pubchemCid: '',
    smiles: '',
    molfile: '',
    category: '',
    supplier: '',
    catalogNo: '',
    lot: '',
    purity: '',
    hazard: '',
    containerSize: '',
    quantity: 0,
    unit: '',
    minQuantity: 0,
    receivedAt: '',
    openedAt: '',
    expiresAt: '',
    private: false,
    owner: '',
    ownerName: '',
    tags: [],
    project: '',
    notes: '',
    links: [],
    photoId: '',
    isExample: false,
    createdBy: '',
    createdAt: '',
    updatedBy: '',
    updatedAt: '',
    version: 1,
    ...p,
  }
}

/** A category the lab adds itself: an item fits when its structure matches the SMARTS pattern. */
export interface CustomCategory {
  name: string
  smarts: string
}

/** Lab-wide settings (config/settings), changed by admins. */
export interface LabSettings {
  /** An opened bottle counts as getting old after this many months. */
  oldMonths: number
  /** The lab's own categories, checked before the built-in ones. */
  categories: CustomCategory[]
  updatedBy: string
  updatedAt: string
}

export const DEFAULT_SETTINGS: LabSettings = { oldMonths: 12, categories: [], updatedBy: '', updatedAt: '' }

/** A small photo of an item (photos/{id}), shrunk in the browser to a JPEG data URL. */
export interface Photo {
  id: string
  itemId: string
  data: string
  /** A private item's photo is readable only by its owner, like the item. */
  private: boolean
  owner: string
}

export type ReportKind = 'equipment' | 'safety' | 'missing' | 'misplaced' | 'cleaning' | 'app' | 'other'
export type ReportUrgency = 'later' | 'soon' | 'urgent'
export type ReportStatus = 'open' | 'working' | 'fixed'

/** A problem a lab member reported: where it is, what is wrong, and how it was fixed. Members only. */
export interface Report {
  id: string
  kind: ReportKind
  urgency: ReportUrgency
  status: ReportStatus
  /** What is wrong, in the reporter's words. */
  text: string
  /** Where: a room, optionally a cabinet/bench in it, optionally a shelf or drawer of that. */
  roomId: string
  unitId: string
  sectionId: string
  /** "Where exactly", e.g. "left corner, behind the balance". */
  spot: string
  /** The chemical or product it is about, if any. */
  itemId: string
  /** A small JPEG (data URL), or ''. */
  photo: string
  /** App problems: the page it happened on and the browser/device. */
  page: string
  device: string
  reportedBy: string
  reportedByUid: string
  reportedAt: string
  takenBy: string
  takenAt: string
  fixedBy: string
  fixedAt: string
  fixNote: string
  updatedAt: string
}
