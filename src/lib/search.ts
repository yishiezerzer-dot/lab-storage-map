import type { Item, Room, Section, Snapshot, Unit } from '@/data/types'

/** Lower-case and strip accents/diacritics (incl. Hebrew niqqud) so "Glycïne" finds "glycine". */
export const normalize = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export interface ItemHit {
  kind: 'item'
  item: Item
  section: Section
  unit: Unit
  room: Room
  path: string
}

export interface UnitHit {
  kind: 'unit'
  unit: Unit
  room: Room
  path: string
}

export type Hit = ItemHit | UnitHit

export function locationPath(room: Room, unit: Unit, section?: Section) {
  return [room.name, unit.name, section?.label].filter(Boolean).join(' › ')
}

/** Every query word must appear somewhere in the item (name, category, notes) or its location. */
export function search(db: Snapshot, query: string, limit = 30): Hit[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []

  const rooms = new Map(db.rooms.map((r) => [r.id, r]))
  const units = new Map(db.units.map((u) => [u.id, u]))
  const sections = new Map(db.sections.map((s) => [s.id, s]))
  const matches = (hay: string) => words.every((w) => hay.includes(w))
  const firstWord = words[0]

  const itemHits: (ItemHit & { score: number })[] = []
  for (const item of db.items) {
    const section = sections.get(item.sectionId)
    const unit = section && units.get(section.unitId)
    const room = unit && rooms.get(unit.roomId)
    if (!section || !unit || !room) continue
    const name = normalize(item.name)
    const hay = [name, item.category, item.notes, room.name, unit.name, section.label].map(normalize).join(' ')
    if (!matches(hay)) continue
    const score = name.startsWith(firstWord) ? 0 : name.includes(firstWord) ? 1 : 2
    itemHits.push({ kind: 'item', item, section, unit, room, path: locationPath(room, unit, section), score })
  }
  itemHits.sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name))

  const unitHits: UnitHit[] = []
  for (const unit of db.units) {
    const room = rooms.get(unit.roomId)
    if (!room || unit.type === 'bench' || unit.type === 'wall' || unit.type === 'other') continue
    if (matches(normalize(unit.name + ' ' + room.name))) {
      unitHits.push({ kind: 'unit', unit, room, path: room.name })
    }
  }

  return [...itemHits.map(({ score: _score, ...h }) => h as ItemHit), ...unitHits].slice(0, limit)
}
