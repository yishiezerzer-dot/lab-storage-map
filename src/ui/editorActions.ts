// Edit-mode actions shared by the keyboard shortcuts, the toolbar and the unit form.
import { newId, type Op } from '@/data/ops'
import { useStore } from '@/data/store'
import type { Rotation, Section, Unit } from '@/data/types'
import { confirmAction } from './confirm'

const r2 = (v: number) => +v.toFixed(2)
const PASTE_OFFSET = 0.5 // m, so a copy doesn't sit exactly on top of the original

/** The copied cabinet with its shelves and drawers. Items are not copied: they are real stock in one place. */
let clipboard: { unit: Unit; sections: Section[] } | null = null
let pastes = 0

export const selectedUnit = () => {
  const { db, selectedUnitId } = useStore.getState()
  return db.units.find((u) => u.id === selectedUnitId) ?? null
}

export function copyUnit(unit: Unit) {
  const { db, showToast } = useStore.getState()
  clipboard = { unit, sections: db.sections.filter((s) => s.unitId === unit.id) }
  pastes = 0
  showToast(`Copied “${unit.name}” (shelves and drawers, not the items)`)
}

export async function pasteUnit() {
  const { db, mutate, select, showToast } = useStore.getState()
  if (!clipboard) {
    showToast('Nothing copied yet: select a cabinet and press Ctrl+C')
    return
  }
  const { unit, sections } = clipboard
  const room = db.rooms.find((r) => r.id === unit.roomId && !r.partOf) ?? db.rooms.find((r) => !r.partOf)
  if (!room) return
  pastes++
  const id = newId('unit')
  const { version: _v, ...rest } = unit
  const ops: Op[] = [
    {
      type: 'upsert',
      entity: 'units',
      record: { ...rest, id, roomId: room.id, x: r2(unit.x + PASTE_OFFSET * pastes), z: r2(unit.z + PASTE_OFFSET * pastes) },
    },
    ...sections.map(({ version: _sv, ...s }): Op => ({ type: 'upsert', entity: 'sections', record: { ...s, id: newId('sec'), unitId: id } })),
  ]
  if (await mutate({ type: 'batch', ops })) select(id, null, false)
}

export async function duplicateUnit(unit: Unit) {
  const { db } = useStore.getState()
  clipboard = { unit, sections: db.sections.filter((s) => s.unitId === unit.id) }
  pastes = 0
  await pasteUnit()
}

/** Deletes at once when the cabinet is empty (Ctrl+Z brings it back); asks first when it holds items. */
export async function deleteUnit(unit: Unit) {
  const { db, mutate, select } = useStore.getState()
  const sectionIds = new Set(db.sections.filter((s) => s.unitId === unit.id).map((s) => s.id))
  const count = db.items.filter((i) => sectionIds.has(i.sectionId)).length
  if (count && !(await confirmAction(`Delete “${unit.name}” and the ${count} item(s) stored in it? You can undo with Ctrl+Z.`))) return
  if (await mutate({ type: 'delete', entity: 'units', id: unit.id })) select(null)
}

export async function cutUnit(unit: Unit) {
  copyUnit(unit)
  await deleteUnit(unit)
}

export function rotateUnit(unit: Unit, step: 90 | -90 = 90) {
  const rotation = (((unit.rotation + step + 360) % 360) as Rotation)
  return useStore.getState().mutate({ type: 'upsert', entity: 'units', record: { ...unit, rotation } })
}

/** Arrow-key nudges show at once and are saved together once the keys are quiet, as one undo step. */
let nudge: { unitId: string; origin: Unit; dx: number; dz: number; timer: ReturnType<typeof setTimeout> } | null = null

export function nudgeUnit(unit: Unit, dx: number, dz: number) {
  if (nudge && nudge.unitId !== unit.id) void flushNudge()
  if (!nudge) nudge = { unitId: unit.id, origin: unit, dx: 0, dz: 0, timer: undefined as unknown as ReturnType<typeof setTimeout> }
  clearTimeout(nudge.timer)
  nudge.dx = r2(nudge.dx + dx)
  nudge.dz = r2(nudge.dz + dz)
  nudge.timer = setTimeout(() => void flushNudge(), 450)
  // Preview only: same version, nothing sent yet.
  const { origin } = nudge
  const moved = { ...origin, x: r2(origin.x + nudge.dx), z: r2(origin.z + nudge.dz) }
  useStore.setState((s) => ({ db: { ...s.db, units: s.db.units.map((u) => (u.id === moved.id ? moved : u)) } }))
}

/** Saves a pending nudge now (before undo, delete, copy...). */
export async function flushNudge() {
  if (!nudge) return
  const { origin, dx, dz, timer } = nudge
  clearTimeout(timer)
  nudge = null
  const { db, mutate } = useStore.getState()
  if (!db.units.some((u) => u.id === origin.id)) return
  // Put the saved position back, then save the move as a normal (undoable) change.
  const restored = { ...db, units: db.units.map((u) => (u.id === origin.id ? origin : u)) }
  useStore.setState({ db: restored })
  if (dx || dz) await mutate({ type: 'upsert', entity: 'units', record: { ...origin, x: r2(origin.x + dx), z: r2(origin.z + dz) } })
}
