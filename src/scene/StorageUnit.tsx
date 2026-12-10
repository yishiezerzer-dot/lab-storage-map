import { Edges } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import type { CameraControls } from '@react-three/drei'
import { useStore } from '@/data/store'
import type { Room, Section, Unit } from '@/data/types'
import { isStorage, slotLayout, snap, TYPE_COLOR, unitElevation, WALL } from './geometry'
import { DrawerHandle, UnitFront } from './UnitFront'

// Lab colours: teal for the selected unit, crimson for the shelf a search or click points at.
const ACCENT = '#1f7b87'
const SHELF_ACCENT = '#da1e48'
const EDGE = '#8a94a0'
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const noRaycast = () => null // swapped back for THREE.Mesh.prototype.raycast (undefined would not restore it)
/** Resize/move grips are drawn on top of everything, so they must also win clicks over nearer units. */
const onGrip = (e: ThreeEvent<PointerEvent | MouseEvent>) => e.intersections.some((i) => i.object.userData.unitGrip)
/** 10 cm steps; hold Alt for free placement. */
const step = (e: ThreeEvent<PointerEvent>, v: number) => (e.nativeEvent.altKey ? v : snap(v))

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
  const open = selected && storage && !editMode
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
    const nx = +step(e, hit.x + g.dx - room.x).toFixed(2)
    const nz = +step(e, hit.z + g.dz - room.z).toFixed(2)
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

  const edgeColor = selected ? ACCENT : hovered ? '#3fa3b0' : EDGE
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
          <mesh position={[0, h / 2, 0]} onClick={(e) => onClick(e)} raycast={open ? noRaycast : THREE.Mesh.prototype.raycast}>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={color} transparent opacity={open ? 0 : 1} depthWrite={!open} />
            <Edges color={edgeColor} lineWidth={selected ? 2 : 1} />
          </mesh>
          {!open && storage && <UnitFront type={u.type} w={w} h={h} d={d} slots={slots} />}
          {open && <OpenCarcass w={w} h={h} d={d} color={color} onClick={(e) => onClick(e)} />}
        </>
      )}

      {storage &&
        slots.map(({ section, center, size }) => {
          const active = section.id === selectedSectionId
          const [sw, sh, sd] = size
          if (section.kind === 'drawer') {
            return (
              <group key={section.id} position={[0, center[1], d / 2 + 0.012]}>
                <mesh onClick={(e) => onClick(e, section.id)}>
                  <boxGeometry args={[sw - 0.02, sh - 0.025, 0.02]} />
                  <meshStandardMaterial color={active ? SHELF_ACCENT : '#f8f9fa'} />
                  <Edges color={active ? SHELF_ACCENT : '#a3acb6'} />
                </mesh>
                <DrawerHandle w={sw} h={sh} />
              </group>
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
                <meshStandardMaterial color={active ? SHELF_ACCENT : ACCENT} transparent opacity={active ? 0.28 : 0.04} depthWrite={false} />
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
  const t = (unit.rotation * Math.PI) / 180
  const cos = Math.cos(t)
  const sin = Math.sin(t)

  const apply = (grip: Grip, delta: THREE.Vector3, free: boolean): Unit => {
    const snap_ = (v: number) => (free ? v : snap(v))
    const s = unit
    // World delta -> the unit's own axes (x = width, z = depth, +z = its front).
    const ldx = delta.x * cos - delta.z * sin
    const ldz = delta.x * sin + delta.z * cos
    const sideX = (sign: number) => {
      const width = r2(Math.max(MIN_SIZE, s.width + sign * snap_(ldx)))
      const k = (sign * (width - s.width)) / 2
      return { ...s, width, x: r2(s.x + k * cos), z: r2(s.z - k * sin) }
    }
    const sideZ = (sign: number) => {
      const depth = r2(Math.max(MIN_SIZE, s.depth + sign * snap_(ldz)))
      const k = (sign * (depth - s.depth)) / 2
      return { ...s, depth, x: r2(s.x + k * sin), z: r2(s.z + k * cos) }
    }
    switch (grip) {
      case 'move':
        return { ...s, x: r2(s.x + snap_(delta.x)), z: r2(s.z + snap_(delta.z)) }
      case 'right':
        return sideX(1)
      case 'left':
        return sideX(-1)
      case 'front':
        return sideZ(1)
      case 'back':
        return sideZ(-1)
      case 'height':
        return { ...s, height: r2(Math.max(MIN_SIZE, s.height + snap_(delta.y))) }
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
      g.last = apply(g.grip, hit.clone().sub(g.start), e.nativeEvent.altKey)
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

  // Each grip is anchored to its edge of the unit and drawn at the same size on screen whatever the
  // zoom: its group is scaled with the camera distance every frame. Offsets are in those scaled units.
  const scaled = useRef<THREE.Group[]>([])
  const at = new THREE.Vector3()
  useFrame(({ camera }) => {
    const first = scaled.current[0]
    if (!first) return
    first.getWorldPosition(at)
    const k = THREE.MathUtils.clamp(camera.position.distanceTo(at) / 13, 0.3, 4)
    for (const g of scaled.current) g?.scale.setScalar(k)
  })
  const grip = (i: number, name: Grip, anchor: [number, number, number], offset: [number, number, number], geometry: React.ReactNode) => (
    <group position={anchor}>
      <group ref={(g) => void (g && (scaled.current[i] = g))}>
        <mesh position={offset} {...bind(name)}>
          {geometry}
          {mat(name)}
        </mesh>
      </group>
    </group>
  )
  const barX = <boxGeometry args={[0.5, 0.08, 0.13]} />
  const barZ = <boxGeometry args={[0.13, 0.08, 0.5]} />

  // Grips sit a little outside the edges so they don't pile up on thin units such as walls.
  return (
    <group>
      {grip(0, 'move', [0, h, 0], [0, 0.3, 0], <sphereGeometry args={[0.13, 20, 14]} />)}
      {grip(1, 'right', [w / 2, h, 0], [0.22, 0.3, 0], barZ)}
      {grip(2, 'left', [-w / 2, h, 0], [-0.22, 0.3, 0], barZ)}
      {grip(3, 'front', [0, h, d / 2], [0, 0.3, 0.22], barX)}
      {grip(4, 'back', [0, h, -d / 2], [0, 0.3, -0.22], barX)}
      {grip(5, 'height', [w / 2, h, d / 2], [0.22, 0.42, 0.22], <coneGeometry args={[0.11, 0.26, 16]} />)}
    </group>
  )
}

/** Back, sides, top and bottom: the unit with its front taken off so the shelves show. */
function OpenCarcass({ w, h, d, color, onClick }: { w: number; h: number; d: number; color: string; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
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
        <mesh key={i} position={pos} onClick={onClick}>
          <boxGeometry args={size} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
    </>
  )
}
