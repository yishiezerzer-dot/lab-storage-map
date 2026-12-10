// Pure helpers for the Reagents and Products pages: where an item is, filters, sorting, warnings.
import { formatDistanceToNowStrict } from 'date-fns'
import type { Item, ItemKind, Room, Section, Snapshot, Unit } from '@/data/types'
import { locationPath, normalize } from './search'

export interface Place {
  room: Room
  unit: Unit
  section: Section
  path: string
}

/** Where every shelf or drawer is: section id → room, unit, section and a readable path. */
export function placesOf(db: Snapshot): Map<string, Place> {
  const rooms = new Map(db.rooms.map((r) => [r.id, r]))
  const units = new Map(db.units.map((u) => [u.id, u]))
  const places = new Map<string, Place>()
  for (const section of db.sections) {
    const unit = units.get(section.unitId)
    const room = unit && rooms.get(unit.roomId)
    if (unit && room) places.set(section.id, { room, unit, section, path: locationPath(room, unit, section) })
  }
  return places
}

export const KIND_LABEL: Record<ItemKind, { one: string; many: string; path: string }> = {
  reagent: { one: 'reagent', many: 'Reagents', path: '/reagents' },
  product: { one: 'product', many: 'Products', path: '/products' },
}

/** Below the minimum amount set on the item (no minimum = never low). */
export const isLow = (i: Item) => i.minQuantity > 0 && i.quantity < i.minQuantity

/** Past its expiry date. `today` is yyyy-mm-dd. */
export const isExpired = (i: Item, today: string) => !!i.expiresAt && i.expiresAt < today

/** An opened bottle counts as getting old after this many months (a setting in step 8). */
export const OLD_AFTER_MONTHS = 12

/** Opened more than `months` months before `today` (yyyy-mm-dd). */
export function isOld(i: Item, months: number, today: string) {
  if (!i.openedAt || months <= 0) return false
  const d = new Date(today + 'T00:00:00Z')
  d.setUTCMonth(d.getUTCMonth() - months)
  return i.openedAt < d.toISOString().slice(0, 10)
}

/** "just now", "5 minutes ago", "3 days ago". */
export const ago = (iso: string, now = Date.now()) =>
  now - Date.parse(iso) < 60_000 ? 'just now' : formatDistanceToNowStrict(new Date(iso), { addSuffix: true })

export const todayISO = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

/** "2 bottles", "0.5 g", or "–" when no amount is known. */
export function fmtAmount(quantity: number, unit: string) {
  const n = Number.isInteger(quantity) ? String(quantity) : String(Math.round(quantity * 1000) / 1000)
  return unit ? `${n} ${unit}` : n
}

export interface ItemFilters {
  q: string
  category: string
  /** 'room:<id>', 'unit:<id>', 'none' (no location yet) or '' (anywhere). */
  place: string
  /** Owner's user id, or ''. */
  owner: string
  visibility: '' | 'lab' | 'private'
  low: boolean
  tag: string
  project: string
}

export const NO_FILTERS: ItemFilters = { q: '', category: '', place: '', owner: '', visibility: '', low: false, tag: '', project: '' }

const FILTER_KEYS = Object.keys(NO_FILTERS) as (keyof ItemFilters)[]

/** Filters live in the page address (?category=…&low=1), so a dashboard card can link to a filtered list. */
export function filtersFromParams(p: URLSearchParams): ItemFilters {
  const v = p.get('visibility')
  return {
    q: p.get('q') ?? '',
    category: p.get('category') ?? '',
    place: p.get('place') ?? '',
    owner: p.get('owner') ?? '',
    visibility: v === 'lab' || v === 'private' ? v : '',
    low: p.get('low') === '1',
    tag: p.get('tag') ?? '',
    project: p.get('project') ?? '',
  }
}

export function filtersToParams(f: ItemFilters, base?: URLSearchParams): URLSearchParams {
  const p = new URLSearchParams(base)
  for (const k of FILTER_KEYS) {
    const value = f[k]
    if (value === '' || value === false) p.delete(k)
    else p.set(k, value === true ? '1' : value)
  }
  return p
}

export const activeFilterCount = (f: ItemFilters) => FILTER_KEYS.filter((k) => k !== 'q' && f[k] !== NO_FILTERS[k]).length

/** Every query word must appear somewhere in the item's names, numbers, labels, notes or location. */
function haystack(i: Item, place?: Place) {
  return normalize(
    [i.name, ...i.synonyms, i.code, i.cas, i.category, i.supplier, i.catalogNo, i.lot, ...i.tags, i.project, i.notes, i.ownerName, place?.path ?? '']
      .filter(Boolean)
      .join(' '),
  )
}

export function filterItems(items: Item[], kind: ItemKind, f: ItemFilters, places: Map<string, Place>): Item[] {
  const words = normalize(f.q).split(/\s+/).filter(Boolean)
  const [placeKind, placeId] = f.place.split(':')
  return items.filter((i) => {
    if (i.kind !== kind) return false
    if (f.category && i.category !== f.category) return false
    if (f.owner && i.owner !== f.owner) return false
    if (f.visibility === 'lab' && i.private) return false
    if (f.visibility === 'private' && !i.private) return false
    if (f.low && !isLow(i)) return false
    if (f.tag && !i.tags.includes(f.tag)) return false
    if (f.project && i.project !== f.project) return false
    const place = places.get(i.sectionId)
    if (f.place === 'none' && place) return false
    if (placeKind === 'room' && place?.room.id !== placeId && place?.room.partOf !== placeId) return false
    if (placeKind === 'unit' && place?.unit.id !== placeId) return false
    if (words.length) {
      const hay = haystack(i, place)
      if (!words.every((w) => hay.includes(w))) return false
    }
    return true
  })
}

export type SortKey = 'name' | 'updated' | 'amount' | 'place'

export function sortItems(items: Item[], key: SortKey, places: Map<string, Place>): Item[] {
  const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  const cmp: Record<SortKey, (a: Item, b: Item) => number> = {
    name: byName,
    updated: (a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt) || byName(a, b),
    // Low stock first, then the smallest amounts.
    amount: (a, b) => Number(isLow(b)) - Number(isLow(a)) || a.quantity - b.quantity || byName(a, b),
    // Items with no location yet go last.
    place: (a, b) => {
      const pa = places.get(a.sectionId)?.path
      const pb = places.get(b.sectionId)?.path
      if (!pa || !pb) return pa ? -1 : pb ? 1 : byName(a, b)
      return pa.localeCompare(pb, undefined, { numeric: true }) || byName(a, b)
    },
  }
  return [...items].sort(cmp[key])
}

const uniqueSorted = (values: string[]) =>
  [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))

/** The values the filter menus offer: only ones some item of this kind actually has. */
export function filterOptions(items: Item[], kind: ItemKind) {
  const mine = items.filter((i) => i.kind === kind)
  const owners = new Map<string, string>()
  for (const i of mine) if (i.owner) owners.set(i.owner, i.ownerName || 'Someone')
  return {
    categories: uniqueSorted(mine.map((i) => i.category)),
    tags: uniqueSorted(mine.flatMap((i) => i.tags)),
    projects: uniqueSorted(mine.map((i) => i.project)),
    owners: [...owners].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
  }
}

/** Rooms and the storage units in them, for the "where" filter and the location picker. */
export function placeOptions(db: Snapshot) {
  const out: { value: string; label: string; depth: 0 | 1 }[] = []
  const unitsWithShelves = new Set(db.sections.map((s) => s.unitId))
  const rooms = db.rooms.filter((r) => !r.partOf).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  for (const room of rooms) {
    const pieces = new Set([room.id, ...db.rooms.filter((r) => r.partOf === room.id).map((r) => r.id)])
    const units = db.units
      .filter((u) => pieces.has(u.roomId) && unitsWithShelves.has(u.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    if (!units.length) continue
    out.push({ value: 'room:' + room.id, label: room.name, depth: 0 })
    for (const u of units) out.push({ value: 'unit:' + u.id, label: u.name, depth: 1 })
  }
  return out
}

/** "a; b ; ;c" → ['a', 'b', 'c'] */
export const splitList = (s: string, sep: RegExp | string) =>
  s
    .split(sep)
    .map((x) => x.trim())
    .filter(Boolean)
