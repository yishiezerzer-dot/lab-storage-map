// Text labels over the 3D map. Plain DOM elements (outside the Canvas) whose screen position is
// updated every frame by <LabelProjector/> (inside the Canvas). Avoids drei <Html>, whose
// per-label React roots race with React 19 rendering.
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '@/data/store'
import { isOpen } from '@/lib/reports'
import { floorLabelShown } from './FloorLabel'
import { cn } from '@/lib/utils'
import { toWorld, type Vec3 } from './geometry'

const els = new Map<string, { el: HTMLDivElement; pos: Vec3 }>()
const v = new THREE.Vector3()

export function LabelProjector() {
  useFrame(({ camera, size }) => {
    for (const [id, { el, pos }] of els) {
      // A room whose name lies on its floor needs no floating label.
      if (id.startsWith('room:') && floorLabelShown.has(id.slice(5))) {
        el.style.visibility = 'hidden'
        continue
      }
      v.set(pos[0], pos[1], pos[2]).project(camera)
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) {
        el.style.visibility = 'hidden'
        continue
      }
      const x = ((v.x + 1) / 2) * size.width
      const y = ((1 - v.y) / 2) * size.height
      el.style.visibility = 'visible'
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
    }
  })
  return null
}

export function LabelLayer() {
  const db = useStore((s) => s.db)
  const hovered = useStore((s) => s.hoveredUnitId)
  const selected = useStore((s) => s.selectedUnitId)
  const hoveredItem = useStore((s) => s.hoveredItem)
  const reports = useStore((s) => s.reports)

  const labels: { id: string; text: string; pos: Vec3; kind: 'room' | 'unit' | 'report'; urgent?: boolean }[] = db.rooms.filter((r) => !r.partOf).map((r) => ({
    id: 'room:' + r.id,
    text: r.name,
    pos: [r.x + r.width / 2, 0.02, r.z + r.depth / 2],
    kind: 'room',
  }))
  for (const id of new Set([hovered, selected])) {
    const unit = db.units.find((u) => u.id === id)
    const room = unit && db.rooms.find((r) => r.id === unit.roomId)
    if (unit && room) {
      labels.push({ id: 'unit:' + unit.id, text: unit.name, pos: toWorld(unit, room, [0, unit.height + 0.3, 0]), kind: 'unit' })
    }
  }

  // Cabinets, benches and instruments with open problem reports (members only) get a red marker.
  const problems = new Map<string, { n: number; urgent: boolean }>()
  for (const r of reports) {
    if (!isOpen(r)) continue
    const unitId = db.sections.find((s) => s.id === r.sectionId)?.unitId || r.unitId
    if (!unitId) continue
    const p = problems.get(unitId) ?? { n: 0, urgent: false }
    problems.set(unitId, { n: p.n + 1, urgent: p.urgent || r.urgency === 'urgent' })
  }
  for (const [unitId, p] of problems) {
    const unit = db.units.find((u) => u.id === unitId)
    const room = unit && db.rooms.find((x) => x.id === unit.roomId)
    if (unit && room) labels.push({ id: 'report:' + unit.id, text: '!' + (p.n > 1 ? ' ' + p.n : ''), pos: toWorld(unit, room, [0, unit.height + 0.12, 0]), kind: 'report', urgent: p.urgent })
  }

  if (hoveredItem) labels.push({ id: 'item:' + hoveredItem.id, text: hoveredItem.name, pos: hoveredItem.pos, kind: 'unit' })

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {labels.map((l) => (
        <div
          key={l.id}
          ref={(el) => {
            if (el) els.set(l.id, { el, pos: l.pos })
            else els.delete(l.id)
          }}
          style={{ visibility: 'hidden' }}
          // A room's tag flies into the room, like its name on the floor.
          onClick={
            l.kind === 'room'
              ? () => useStore.getState().flyTo('room', l.id.slice(5))
              : l.kind === 'report'
                ? () => useStore.getState().select(l.id.slice(7), null, true)
                : undefined
          }
          title={l.kind === 'report' ? 'Open problem reported here' : undefined}
          className={
            l.kind === 'report'
              ? cn(
                  'pointer-events-auto absolute top-0 left-0 cursor-pointer rounded-full px-1.5 py-0.5 text-[11px] leading-none font-bold whitespace-nowrap text-white shadow-md ring-2 ring-white',
                  l.urgent ? 'bg-brand-crimson' : 'bg-brand-amber',
                )
              : l.kind === 'room'
              ? 'pointer-events-auto absolute top-0 left-0 cursor-pointer rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap text-stone-500 uppercase shadow-sm ring-1 ring-stone-200/70'
              : 'absolute top-0 left-0 z-10 rounded-md bg-[#173f45]/90 px-2 py-1 text-xs font-medium whitespace-nowrap text-white shadow-lg'
          }
        >
          {l.text}
        </div>
      ))}
    </div>
  )
}
