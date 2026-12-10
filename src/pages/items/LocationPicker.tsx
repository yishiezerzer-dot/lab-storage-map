// Room → cabinet → shelf, or "no location yet"; or pick the shelf on the 3D map.
import { useMemo, useState } from 'react'
import { Map as MapIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MapPickerDialog } from '@/map/MapPickerDialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { Snapshot } from '@/data/types'
import { placesOf } from '@/lib/items'

const NONE = '__none'
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true })

export function LocationPicker({ db, sectionId, onChange }: { db: Snapshot; sectionId: string; onChange: (sectionId: string) => void }) {
  const place = useMemo(() => placesOf(db).get(sectionId), [db, sectionId])
  const rooms = db.rooms.filter((r) => !r.partOf).sort(byName)
  const roomId = place ? place.room.partOf || place.room.id : ''
  const pieces = new Set([roomId, ...db.rooms.filter((r) => r.partOf === roomId).map((r) => r.id)])
  const withShelves = new Set(db.sections.map((s) => s.unitId))
  const units = db.units.filter((u) => pieces.has(u.roomId) && withShelves.has(u.id)).sort(byName)
  const sections = place ? db.sections.filter((s) => s.unitId === place.unit.id).sort((a, b) => a.index - b.index) : []

  const [picking, setPicking] = useState(false)

  const firstShelf = (unitId: string) => db.sections.filter((s) => s.unitId === unitId).sort((a, b) => a.index - b.index)[0]?.id ?? ''
  const pickRoom = (id: string) => {
    if (id === NONE) return onChange('')
    const pieceIds = new Set([id, ...db.rooms.filter((r) => r.partOf === id).map((r) => r.id)])
    const unit = db.units.filter((u) => pieceIds.has(u.roomId) && withShelves.has(u.id)).sort(byName)[0]
    onChange(unit ? firstShelf(unit.id) : '')
  }

  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Select value={roomId || NONE} onValueChange={pickRoom}>
          <SelectTrigger className="w-full min-w-0" aria-label="Room">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>No location yet</SelectItem>
            {rooms.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={place?.unit.id ?? ''} onValueChange={(id) => onChange(firstShelf(id))} disabled={!place}>
          <SelectTrigger className="w-full min-w-0" aria-label="Cabinet, fridge or drawer unit">
            <SelectValue placeholder="Cabinet" />
          </SelectTrigger>
          <SelectContent>
            {units.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sectionId} onValueChange={onChange} disabled={!place}>
          <SelectTrigger className="w-full min-w-0" aria-label="Shelf or drawer">
            <SelectValue placeholder="Shelf" />
          </SelectTrigger>
          <SelectContent>
            {sections.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setPicking(true)}>
        <MapIcon /> Pick on the map
      </Button>
      <MapPickerDialog open={picking} onOpenChange={setPicking} sectionId={sectionId} onPick={onChange} />
    </div>
  )
}
