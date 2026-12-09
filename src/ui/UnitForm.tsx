import { RotateCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { newId } from '@/data/ops'
import { useStore } from '@/data/store'
import { UNIT_TYPES, type Rotation, type Section, type SectionKind, type Unit, type UnitType } from '@/data/types'
import { TYPE_LABEL } from '@/scene/geometry'
import { Field, Select, toNum } from './fields'
import { confirmAction } from './confirm'

/** Edit-mode settings for one unit: name, type, room, size, rotation, delete. */
export function UnitForm({ unit }: { unit: Unit }) {
  const db = useStore((s) => s.db)
  const { mutate } = useStore.getState()
  const [name, setName] = useState(unit.name)
  const [type, setType] = useState<UnitType>(unit.type)
  const [roomId, setRoomId] = useState(unit.roomId)
  const [w, setW] = useState(String(unit.width))
  const [d, setD] = useState(String(unit.depth))
  const [h, setH] = useState(String(unit.height))
  const [busy, setBusy] = useState(false)

  const dirty =
    name !== unit.name ||
    type !== unit.type ||
    roomId !== unit.roomId ||
    toNum(w, unit.width) !== unit.width ||
    toNum(d, unit.depth) !== unit.depth ||
    toNum(h, unit.height) !== unit.height

  const save = async (patch: Partial<Unit> = {}) => {
    setBusy(true)
    const record: Unit = {
      ...unit,
      name: name.trim() || unit.name,
      type,
      roomId,
      width: Math.max(0.1, toNum(w, unit.width)),
      depth: Math.max(0.1, toNum(d, unit.depth)),
      height: Math.max(0.1, toNum(h, unit.height)),
      ...patch,
    }
    await mutate({ type: 'upsert', entity: 'units', record })
    setBusy(false)
  }

  const rotate = () => save({ rotation: (((unit.rotation + 90) % 360) as Rotation) })

  const remove = async () => {
    const count = db.items.filter((i) => db.sections.some((s) => s.unitId === unit.id && s.id === i.sectionId)).length
    const msg = count
      ? `Delete “${unit.name}” and the ${count} item(s) stored in it? This cannot be undone.`
      : `Delete “${unit.name}”?`
    if (!(await confirmAction(msg))) return
    await mutate({ type: 'delete', entity: 'units', id: unit.id })
  }

  return (
    <section className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Unit settings</h3>
        <p className="text-[11px] text-slate-400">On the map: drag it or the ball to move, bars to resize, arrow for height</p>
      </div>
      <div className="grid gap-2.5">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="Type">
            <Select value={type} onChange={(v) => setType(v as UnitType)} options={UNIT_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))} />
          </Field>
          <Field label="Room">
            <Select value={roomId} onChange={setRoomId} options={db.rooms.filter((r) => !r.partOf).map((r) => ({ value: r.id, label: r.name }))} />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          <Field label="Width (m)">
            <Input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} />
          </Field>
          <Field label="Depth (m)">
            <Input inputMode="decimal" value={d} onChange={(e) => setD(e.target.value)} />
          </Field>
          <Field label="Height (m)">
            <Input inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button size="sm" onClick={() => save()} disabled={!dirty || busy}>
            Save
          </Button>
          <Button size="sm" variant="outline" onClick={rotate} disabled={busy}>
            <RotateCw /> Rotate 90°
          </Button>
          <Button size="sm" variant="ghost" className="ml-auto text-red-600 hover:text-red-700" onClick={remove}>
            <Trash2 /> Delete
          </Button>
        </div>
      </div>
    </section>
  )
}

/** Edit-mode list of shelves and drawers: rename, delete, add. */
export function SectionsEditor({ unit, sections }: { unit: Unit; sections: Section[] }) {
  const db = useStore((s) => s.db)
  const { mutate } = useStore.getState()

  const add = (kind: SectionKind) => {
    const nextIndex = Math.max(0, ...sections.map((s) => s.index)) + 1
    const n = sections.filter((s) => s.kind === kind).length + 1
    void mutate({
      type: 'upsert',
      entity: 'sections',
      record: { id: newId('sec'), unitId: unit.id, kind, index: nextIndex, label: `${kind === 'shelf' ? 'Shelf' : 'Drawer'} ${n}` },
    })
  }

  const rename = (section: Section, label: string) => {
    if (label.trim() && label !== section.label) {
      void mutate({ type: 'upsert', entity: 'sections', record: { ...section, label: label.trim() } })
    }
  }

  const remove = async (section: Section) => {
    const count = db.items.filter((i) => i.sectionId === section.id).length
    if (count && !(await confirmAction(`“${section.label}” holds ${count} item(s). Delete it and its items?`))) return
    void mutate({ type: 'delete', entity: 'sections', id: section.id })
  }

  return (
    <section className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Shelves & drawers</h3>
      <ul className="grid gap-1.5">
        {sections.map((s) => (
          <li key={s.id + s.version} className="flex items-center gap-2">
            <span className="w-12 text-[11px] text-slate-400">{s.kind}</span>
            <Input
              defaultValue={s.label}
              className="h-8"
              aria-label={`Name of ${s.label}`}
              onBlur={(e) => rename(s, e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${s.label}`} onClick={() => remove(s)}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="outline" onClick={() => add('shelf')}>
          + Shelf
        </Button>
        <Button size="sm" variant="outline" onClick={() => add('drawer')}>
          + Drawer
        </Button>
      </div>
    </section>
  )
}
