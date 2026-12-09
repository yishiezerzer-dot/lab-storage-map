import { Edges } from '@react-three/drei'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import type { CameraControls } from '@react-three/drei'
import { useStore } from '@/data/store'
import type { Room, Section, Unit } from '@/data/types'
import { isStorage, slotLayout, snap, TYPE_COLOR, unitElevation, WALL } from './geometry'

const ACCENT = '#2563eb'
const EDGE = '#8a94a0'
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const noRaycast = () => null
/** Resize/move grips are drawn on top of everything, so they must also win clicks over nearer units. */
const onGrip = (e: ThreeEvent<PointerEvent | MouseEvent>) => e.intersections.some((i) => i.object.userData.unitGrip)

export function StorageUnit({ unit, room, sections }: { unit: Unit; room: Room; sections: Section[] }) {
  const selected = useStore((s) => s.selectedUnitId === unit.id)
  const hovered = useStore((s) => s.hoveredUnitId === unit.id)
  const selectedSectionId = useStore((s) => (s.selectedUnitId === unit.id ? s.selectedSectionId : null))
  const editMode = useStore((s) => s.editMode && !s.roomTool)
  const roomTool = useStore((s) => s.editMode && s.roomTool)
  const { select, setHover, mutate } = useStore.getState()
  const controls = useThree((s) => s.controls) as unknown as CameraControls | null

  const storage = isStorage(unit.type)
  const interactive = (storage || editMode) && !roomTool
  const open = selected && storage
  // While dragging or resizing, the unit is drawn from this preview until the change is saved.
  const [live, setLive] = useState<Unit | null>(null)
  const u = live ?? unit
  const { width: w, depth: d, height: h } = u

  // Edit-mode dragging on the floor (room-local coordinates, snapped to 10 cm).
  const [drag, setDrag] = useState<[number, number] | null>(null)
  const dragRef = useRef<{ dx: number; dz: number; moved: boolean } | null>(null)
  const [lx, lz] = drag ?? [u.x, u.z]
  const hit = new THREE.Vector3()

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!editMode || onGrip(e) || !e.ray.intersectPlane(floor, hit)) return
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    dragRef.current = { dx: room.x + unit.x - hit.x, dz: room.z + unit.z - hit.z, moved: false }
    if (controls) controls.enabled = false
  }
  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const g = dragRef.current
    if (!g || !e.ray.intersectPlane(floor, hit)) return
    e.stopPropagation()
    const nx = +snap(hit.x + g.dx - room.x).toFixed(2)
    const nz = +snap(hit.z + g.dz - room.z).toFixed(2)
    if (nx !== unit.x || nz !== unit.z) g.moved = true
    setDrag([nx, nz])
  }
  const onPointerUp = async (e: ThreeEvent<PointerEvent>) => {
    const g = dragRef.current
    if (!g) return
    e.stopPropagation()
    ;(e.target as Element).releasePointerCapture(e.pointerId)
    dragRef.current = null
    if (controls) controls.enabled = true
    if (g.moved && drag) await mutate({ type: 'upsert', entity: 'units', record: { ...unit, x: drag[0], z: drag[1] } })
    setDrag(null)
  }

  const onClick = (e: ThreeEvent<MouseEvent>, sectionId: string | null = null) => {
    if (!interactive || e.delta > 4 || onGrip(e)) return
    e.stopPropagation()
    select(unit.id, sectionId, !editMode)
  }

  const edgeColor = selected ? ACCENT : hovered ? '#3b82f6' : EDGE
  const color = TYPE_COLOR[unit.type]
  const slots = slotLayout(u, sections)

  const commitResize = async (next: Unit) => {
    await mutate({ type: 'upsert', entity: 'units', record: next })
    setLive(null)
  }

  return (
    <group
      position={[room.x + lx, unitElevation(u), room.z + lz]}
      rotation-y={(unit.rotation * Math.PI) / 180}
      onPointerOver={(e) => {
        if (!interactive || onGrip(e)) return
        e.stopPropagation()
        setHover(unit.id)
        document.body.style.cursor = editMode ? 'grab' : 'pointer'
      }}
      onPointerOut={() => {
        setHover(null)
        document.body.style.cursor = ''
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {unit.type === 'bench' ? (
        <mesh position={[0, h - 0.02, 0]} onClick={(e) => onClick(e)}>
          <boxGeometry args={[w, 0.04, d]} />
          <meshStandardMaterial color={selected ? '#7c8794' : color} />
          <Edges color={edgeColor} />
        </mesh>
      ) : (
        <>
          {/* Outline + click target for the whole unit. */}
          <mesh position={[0, h / 2, 0]} onClick={(e) => onClick(e)} raycast={open ? noRaycast : undefined}>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={color} transparent opacity={open ? 0 : 1} depthWrite={!open} />
            <Edges color={edgeColor} lineWidth={selected ? 2 : 1} />
          </mesh>
          {open && <OpenCarcass w={w} h={h} d={d} color={color} />}
        </>
      )}

      {storage &&
        slots.map(({ section, center, size }) => {
          const active = section.id === selectedSectionId
          const [sw, sh, sd] = size
          if (section.kind === 'drawer') {
            return (
              <mesh
                key={section.id}
                position={[0, center[1], d / 2 + 0.012]}
                onClick={(e) => onClick(e, section.id)}
              >
                <boxGeometry args={[sw - 0.02, sh - 0.025, 0.02]} />
                <meshStandardMaterial color={active ? ACCENT : '#f8f9fa'} />
                <Edges color={active ? ACCENT : '#a3acb6'} />
              </mesh>
            )
          }
          if (!open) return null
          return (
            <group key={section.id} position={center}>
              {/* Shelf board at the bottom of the slot */}
              <mesh position={[0, -sh / 2 + 0.01, 0]}>
                <boxGeometry args={[sw, 0.02, sd]} />
                <meshStandardMaterial color="#cfd5dc" />
              </mesh>
              {/* Clickable volume of the shelf, tinted when selected */}
              <mesh onClick={(e) => onClick(e, section.id)}>
                <boxGeometry args={[sw - 0.01, sh - 0.03, sd]} />
                <meshStandardMaterial color={ACCENT} transparent opacity={active ? 0.28 : 0.04} depthWrite={false} />
              </mesh>
            </group>
          )
        })}

      {selected && editMode && (
        <UnitHandles key={unit.id + unit.version} unit={unit} shown={u} onPreview={setLive} onCommit={commitResize} onCancel={() => setLive(null)} />
      )}
    </group>
  )
}

type Grip = 'move' | 'left' | 'right' | 'front' | 'back' | 'height'
const HANDLE = '#2563eb'
const r2 = (v: number) => +v.toFixed(2)
const MIN_SIZE = 0.05

/** Edit mode, selected unit: grips floating just above it (so units under a bench can be grabbed too).
 *  Ball = move, side bars = width/depth (the opposite side stays put), arrow = height. 10 cm steps.
 *  Drawn in the unit's own rotated frame, on top of everything. */
function UnitHandles({
  unit,
  shown,
  onPreview,
  onCommit,
  onCancel,
}: {
  unit: Unit
  shown: Unit
  onPreview: (u: Unit) => void
  onCommit: (u: Unit) => void
  onCancel: () => void
}) {
  const controls = useThree((s) => s.controls) as unknown as CameraControls | null
  const camera = useThree((s) => s.camera)
  const drag = useRef<{ grip: Grip; plane: THREE.Plane; start: THREE.Vector3; last: Unit } | null>(null)
  const [active, setActive] = useState<Grip | null>(null)
  const hit = new THREE.Vector3()
  const { width: w, depth: d, height: h } = shown
  const y = h + 0.25
  const t = (unit.rotation * Math.PI) / 180
  const cos = Math.cos(t)
  const sin = Math.sin(t)

  const apply = (grip: Grip, delta: THREE.Vector3): Unit => {
    const s = unit
    // World delta -> the unit's own axes (x = width, z = depth, +z = its front).
    const ldx = delta.x * cos - delta.z * sin
    const ldz = delta.x * sin + delta.z * cos
    const sideX = (sign: number) => {
      const width = r2(Math.max(MIN_SIZE, s.width + sign * snap(ldx)))
      const k = (sign * (width - s.width)) / 2
      return { ...s, width, x: r2(s.x + k * cos), z: r2(s.z - k * sin) }
    }
    const sideZ = (sign: number) => {
      const depth = r2(Math.max(MIN_SIZE, s.depth + sign * snap(ldz)))
      const k = (sign * (depth - s.depth)) / 2
      return { ...s, depth, x: r2(s.x + k * sin), z: r2(s.z + k * cos) }
    }
    switch (grip) {
      case 'move':
        return { ...s, x: r2(s.x + snap(delta.x)), z: r2(s.z + snap(delta.z)) }
      case 'right':
        return sideX(1)
      case 'left':
        return sideX(-1)
      case 'front':
        return sideZ(1)
      case 'back':
        return sideZ(-1)
      case 'height':
        return { ...s, height: r2(Math.max(MIN_SIZE, s.height + snap(delta.y))) }
    }
  }

  const bind = (grip: Grip) => ({
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      let plane: THREE.Plane
      if (grip === 'height') {
        // A vertical plane facing the camera, through the grip.
        const n = new THREE.Vector3()
        camera.getWorldDirection(n)
        n.y = 0
        if (n.lengthSq() < 1e-6) n.set(0, 0, 1)
        plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n.normalize(), e.point)
      } else {
        plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y)
      }
      if (!e.ray.intersectPlane(plane, hit)) return
      ;(e.target as Element).setPointerCapture(e.pointerId)
      drag.current = { grip, plane, start: hit.clone(), last: unit }
      setActive(grip)
      if (controls) controls.enabled = false
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      const g = drag.current
      if (!g || !e.ray.intersectPlane(g.plane, hit)) return
      e.stopPropagation()
      g.last = apply(g.grip, hit.clone().sub(g.start))
      onPreview(g.last)
    },
    onPointerUp: (e: ThreeEvent<PointerEvent>) => {
      const g = drag.current
      if (!g) return
      e.stopPropagation()
      ;(e.target as Element).releasePointerCapture(e.pointerId)
      drag.current = null
      setActive(null)
      if (controls) controls.enabled = true
      const a = g.last
      const changed = a.x !== unit.x || a.z !== unit.z || a.width !== unit.width || a.depth !== unit.depth || a.height !== unit.height
      if (changed) onCommit(a)
      else onCancel()
    },
    onClick: (e: ThreeEvent<MouseEvent>) => e.stopPropagation(),
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      document.body.style.cursor = grip === 'move' ? 'move' : grip === 'height' ? 'ns-resize' : 'grab'
    },
    onPointerOut: () => (document.body.style.cursor = ''),
    renderOrder: 10,
    userData: { unitGrip: true },
  })

  const mat = (grip: Grip) => (
    <meshBasicMaterial color={HANDLE} transparent depthTest={false} opacity={active === grip ? 1 : 0.85} />
  )
  const bar = (grip: Grip, px: number, pz: number, alongX: boolean) => (
    <mesh position={[px, y, pz]} {...bind(grip)}>
      <boxGeometry args={alongX ? [Math.max(0.15, Math.min(0.8, w * 0.6)), 0.08, 0.12] : [0.12, 0.08, Math.max(0.15, Math.min(0.8, d * 0.6))]} />
      {mat(grip)}
    </mesh>
  )

  // Grips sit a little outside the edges so they don't pile up on thin units such as walls.
  const gap = 0.2
  return (
    <group>
      {bar('right', w / 2 + gap, 0, false)}
      {bar('left', -w / 2 - gap, 0, false)}
      {bar('front', 0, d / 2 + gap, true)}
      {bar('back', 0, -d / 2 - gap, true)}
      <mesh position={[0, y, 0]} {...bind('move')}>
        <sphereGeometry args={[0.12, 20, 14]} />
        {mat('move')}
      </mesh>
      <mesh position={[w / 2 + gap, y + 0.12, d / 2 + gap]} {...bind('height')}>
        <coneGeometry args={[0.1, 0.24, 16]} />
        {mat('height')}
      </mesh>
    </group>
  )
}

/** Back, sides, top and bottom: the unit with its front taken off so the shelves show. */
function OpenCarcass({ w, h, d, color }: { w: number; h: number; d: number; color: string }) {
  const panels: [[number, number, number], [number, number, number]][] = [
    [[0, h / 2, -d / 2 + WALL / 2], [w, h, WALL]],
    [[-w / 2 + WALL / 2, h / 2, 0], [WALL, h, d]],
    [[w / 2 - WALL / 2, h / 2, 0], [WALL, h, d]],
    [[0, h - WALL / 2, 0], [w, WALL, d]],
    [[0, WALL / 2, 0], [w, WALL, d]],
  ]
  return (
    <>
      {panels.map(([pos, size], i) => (
        <mesh key={i} position={pos}>
          <boxGeometry args={size} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
    </>
  )
}
