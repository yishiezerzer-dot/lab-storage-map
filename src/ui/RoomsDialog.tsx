import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { newId } from '@/data/ops'
import { useStore } from '@/data/store'
import type { Room } from '@/data/types'
import { roomsBounds } from '@/scene/geometry'
import { Field, toNum } from './fields'

/** Edit mode: rooms are rectangles; set name, corner position and size in metres. */
export function RoomsDialog({ onClose }: { onClose: () => void }) {
  const rooms = useStore((s) => s.db.rooms)
  const { mutate } = useStore.getState()

  const add = () => {
    const b = roomsBounds(rooms)
    void mutate({
      type: 'upsert',
      entity: 'rooms',
      record: { id: newId('room'), name: 'New room', x: +(b.maxX + 0.5).toFixed(1), z: 0, width: 4, depth: 4, color: '#eef1f4' },
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Rooms</DialogTitle>
          <DialogDescription>
            Positions are in metres from the main entrance: X runs down the main lab, Z across it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {rooms.map((room) => (
            <RoomRow key={room.id + room.version} room={room} />
          ))}
        </div>
        <Button variant="outline" onClick={add}>
          <Plus /> Add room
        </Button>
      </DialogContent>
    </Dialog>
  )
}

function RoomRow({ room }: { room: Room }) {
  const db = useStore((s) => s.db)
  const { mutate } = useStore.getState()
  const [v, setV] = useState({
    name: room.name,
    x: String(room.x),
    z: String(room.z),
    width: String(room.width),
    depth: String(room.depth),
  })
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value })
  const next: Room = {
    ...room,
    name: v.name.trim() || room.name,
    x: toNum(v.x, room.x),
    z: toNum(v.z, room.z),
    width: Math.max(0.5, toNum(v.width, room.width)),
    depth: Math.max(0.5, toNum(v.depth, room.depth)),
  }
  const dirty = (['name', 'x', 'z', 'width', 'depth'] as const).some((k) => next[k] !== room[k])

  const remove = () => {
    const units = db.units.filter((u) => u.roomId === room.id).length
    const msg = units
      ? `Delete “${room.name}” with its ${units} unit(s) and everything stored in them? This cannot be undone.`
      : `Delete “${room.name}”?`
    if (confirm(msg)) void mutate({ type: 'delete', entity: 'rooms', id: room.id })
  }

  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-end gap-2">
        <Field label="Name" className="flex-1">
          <Input value={v.name} onChange={set('name')} />
        </Field>
        <Button variant="ghost" size="icon" aria-label={`Delete ${room.name}`} onClick={remove}>
          <Trash2 />
        </Button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-2">
        <Field label="X (m)">
          <Input inputMode="decimal" value={v.x} onChange={set('x')} />
        </Field>
        <Field label="Z (m)">
          <Input inputMode="decimal" value={v.z} onChange={set('z')} />
        </Field>
        <Field label="Width">
          <Input inputMode="decimal" value={v.width} onChange={set('width')} />
        </Field>
        <Field label="Depth">
          <Input inputMode="decimal" value={v.depth} onChange={set('depth')} />
        </Field>
      </div>
      {dirty && (
        <Button size="sm" className="mt-2" onClick={() => void mutate({ type: 'upsert', entity: 'rooms', record: next })}>
          Save room
        </Button>
      )}
    </div>
  )
}
