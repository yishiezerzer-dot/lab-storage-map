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
import { confirmAction } from './confirm'

/** Edit mode: rooms are rectangles, optionally joined with extra pieces into L or T shapes. */
export function RoomsDialog({ onClose }: { onClose: () => void }) {
  const rooms = useStore((s) => s.db.rooms)
  const { mutate } = useStore.getState()

  const add = () => {
    const b = roomsBounds(rooms)
    void mutate({
      type: 'upsert',
      entity: 'rooms',
      record: { id: newId('room'), name: 'New room', x: +(b.maxX + 0.5).toFixed(1), z: 0, width: 4, depth: 4, color: '#eef1f4', partOf: '' },
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Rooms</DialogTitle>
          <DialogDescription>
            Easiest: close this and drag the blue handles on the map. The ball moves a room, the bars resize
            it. Here you can type exact metres (X runs down the main lab from the entrance, Z across it) and
            add pieces to make L or T shapes.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {rooms
            .filter((r) => !r.partOf)
            .map((room) => (
              <div key={room.id} className="grid gap-2">
                <RoomRow key={room.id + room.version} room={room} />
                {rooms
                  .filter((p) => p.partOf === room.id)
                  .map((p, i) => (
                    <RoomRow key={p.id + p.version} room={p} pieceNo={i + 1} />
                  ))}
              </div>
            ))}
        </div>
        <Button variant="outline" onClick={add}>
          <Plus /> Add room
        </Button>
      </DialogContent>
    </Dialog>
  )
}

function RoomRow({ room, pieceNo }: { room: Room; pieceNo?: number }) {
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

  const addPiece = () =>
    void mutate({
      type: 'upsert',
      entity: 'rooms',
      record: { id: newId('piece'), name: '', x: 0, z: room.depth, width: Math.min(2, room.width), depth: 2, color: room.color, partOf: room.id },
    })

  const remove = async () => {
    const units = db.units.filter((u) => u.roomId === room.id).length
    const pieces = db.rooms.filter((r) => r.partOf === room.id).length
    const extra = [units && `its ${units} unit(s) and everything stored in them`, pieces && `${pieces} extra piece(s)`]
      .filter(Boolean)
      .join(' and ')
    const msg = pieceNo
      ? `Remove piece ${pieceNo} of this room?`
      : extra
        ? `Delete “${room.name}” with ${extra}? This cannot be undone.`
        : `Delete “${room.name}”?`
    if (await confirmAction(msg)) void mutate({ type: 'delete', entity: 'rooms', id: room.id })
  }

  return (
    <div className={pieceNo ? 'ml-5 rounded-xl border border-dashed border-border p-3' : 'rounded-xl border border-border p-3'}>
      <div className="flex items-end gap-2">
        {pieceNo ? (
          <p className="flex-1 text-sm text-foreground/80">
            Piece {pieceNo} <span className="text-muted-foreground">· X/Z measured from the room's corner</span>
          </p>
        ) : (
          <Field label="Name" className="flex-1">
            <Input value={v.name} onChange={set('name')} />
          </Field>
        )}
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
      <div className="mt-2 flex gap-2">
        {dirty && (
          <Button size="sm" onClick={() => void mutate({ type: 'upsert', entity: 'rooms', record: next })}>
            Save {pieceNo ? 'piece' : 'room'}
          </Button>
        )}
        {!pieceNo && (
          <Button size="sm" variant="outline" onClick={addPiece}>
            <Plus /> Add piece (L/T shape)
          </Button>
        )}
      </div>
    </div>
  )
}
