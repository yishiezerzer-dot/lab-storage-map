import { RoundedBox } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Select } from '@react-three/postprocessing'
import { useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { CameraControls } from '@react-three/drei'
import { useStore } from '@/data/store'
import type { Item, Room, Section, Unit } from '@/data/types'
import { isStorage, slotLayout, snap, unitElevation, unitFootprint } from './geometry'
import { isShelfItem, OpenUnit, ShelfItems } from './OpenUnit'
import { CRIMSON, damp, intro, INTRO_RISE, reducedMotion, TYPE_COLOR } from './style'
import { DrawerHandle, UnitFront } from './UnitFront'

const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const noRaycast = () => null // swapped back for THREE.Mesh.prototype.raycast (undefined would not restore it)
/** Resize/move grips are drawn on top of everything, so they must also win clicks over nearer units. */
const onGrip = (e: ThreeEvent<PointerEvent | MouseEvent>) => e.intersections.some((i) => i.object.userData.unitGrip)
/** 10 cm steps; hold Alt for free placement. */
const step = (e: ThreeEvent<PointerEvent>, v: number) => (e.nativeEvent.altKey ? v : snap(v))

/** Where the camera is looking when a unit is opened: other units in the way fade out. */
export const focusTarget = {
  point: null as THREE.Vector3 | null,
  unitId: null as string | null,
  /** Points spread over the opened unit's front: anything hiding one of them fades. */
  sights: [] as THREE.Vector3[],
}
const LIFT = 0.035
const FADED = 0.16

const ray = new THREE.Ray()
const box = new THREE.Box3()
const hitPoint = new THREE.Vector3()

export function StorageUnit({ unit, room, sections, introDelay }: { unit: Unit; room: Room; sections: Section[]; introDelay: number }) {
  const selected = useStore((s) => s.selectedUnitId === unit.id)
  const hovered = useStore((s) => s.hoveredUnitId === unit.id)
  const selectedSectionId = useStore((s) => (s.selectedUnitId === unit.id ? s.selectedSectionId : null))
  const editMode = useStore((s) => s.editMode && !s.roomTool)
  const roomTool = useStore((s) => s.editMode && s.roomTool)
  const allItems = useStore((s) => s.db.items)
  const { select, setHover, mutate } = useStore.getState()
  const controls = useThree((s) => s.controls) as unknown as CameraControls | null
  const invalidate = useThree((s) => s.invalidate)

  const storage = isStorage(unit.type)
  const interactive = (storage || editMode) && !roomTool
  const open = selected && storage && !editMode
  // The opened view stays mounted while its doors close again.
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)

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
    if (!editMode && e.intersections.some((i) => isShelfItem(i.object))) return // the bottle opens its own page
    e.stopPropagation()
    select(unit.id, sectionId, !editMode)
  }

  const color = TYPE_COLOR[unit.type]
  const slots = slotLayout(u, sections)
  const sectionIds = useMemo(() => new Set(slots.map((s) => s.section.id)), [slots])
  const items = useMemo(() => (shown ? allItems.filter((i) => sectionIds.has(i.sectionId)) : []), [shown, allItems, sectionIds])

  const commitResize = async (next: Unit) => {
    await mutate({ type: 'upsert', entity: 'units', record: next })
    setLive(null)
  }

  // ---- Motion: intro rise, hover lift, fading out of the way of an opened unit -------------------
  const inner = useRef<THREE.Group>(null)
  const state = useRef({ lift: 0, fade: 1, risen: false })
  const latest = useRef({ hovered, open, editMode, selected })
  latest.current = { hovered, open, editMode, selected }
  const footprint = unitFootprint(u, room)
  const elevation = unitElevation(u)

  useFrame(({ camera }, dt) => {
    const g = inner.current
    if (!g) return
    const st = state.current
    const now = latest.current
    let busy = false

    // Intro: rise out of the floor, staggered from the entrance inwards.
    let rise = 1
    if (intro.start && !st.risen) {
      const t = (performance.now() / 1000 - intro.start - introDelay) / INTRO_RISE
      const k = Math.min(1, Math.max(0, t))
      rise = 1 - Math.pow(1 - k, 3)
      if (k >= 1) st.risen = true
      else busy = true
    }

    // Hover: lift a little off the floor.
    const liftTo = now.hovered && !now.open && !now.editMode ? LIFT : 0
    st.lift = reducedMotion() ? liftTo : damp(st.lift, liftTo, 16, dt)
    if (Math.abs(st.lift - liftTo) > 1e-4) busy = true
    else st.lift = liftTo

    // See-through: fade while standing between the camera and the opened unit.
    let fadeTo = 1
    if (focusTarget.unitId && !now.selected) {
      box.min.set(footprint.x, elevation, footprint.z)
      box.max.set(footprint.x + footprint.w, elevation + h, footprint.z + footprint.d)
      for (const p of focusTarget.sights) {
        ray.origin.copy(camera.position)
        ray.direction.copy(p).sub(camera.position)
        const dist = ray.direction.length()
        ray.direction.normalize()
        if (ray.intersectBox(box, hitPoint) && hitPoint.distanceTo(camera.position) < dist - 0.15) {
          fadeTo = FADED
          break
        }
      }
    }
    if (Math.abs(st.fade - fadeTo) > 0.004) {
      st.fade = reducedMotion() ? fadeTo : damp(st.fade, fadeTo, 10, dt)
      if (Math.abs(st.fade - fadeTo) <= 0.004) st.fade = fadeTo
      applyFade(g, st.fade)
      busy = true
    }

    g.position.y = st.lift
    g.scale.y = Math.max(0.001, rise)
    if (busy) invalidate()
  })

  const body = (
    <RoundedBox
      args={[w, h, d]}
      radius={Math.min(0.014, w / 4, d / 4, h / 4)}
      smoothness={2}
      bevelSegments={2}
      position={[0, h / 2, 0]}
      onClick={(e) => onClick(e)}
      raycast={shown ? noRaycast : THREE.Mesh.prototype.raycast}
      visible={!shown}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial color={color} roughness={0.85} />
    </RoundedBox>
  )

  return (
    <group
      position={[room.x + lx, elevation, room.z + lz]}
      rotation-y={(unit.rotation * Math.PI) / 180}
      onPointerOver={(e) => {
        if (!interactive || onGrip(e)) return
        // Let the pointer reach a bottle on an open shelf (behind the shelf's click target).
        if (!e.intersections.some((i) => isShelfItem(i.object))) e.stopPropagation()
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
      <group ref={inner}>
        <Select enabled={(hovered && !open) || (selected && editMode)}>
          {unit.type === 'bench' ? (
            <Bench w={w} h={h} d={d} color={color} onClick={(e) => onClick(e)} />
          ) : (
            body
          )}
        </Select>
        {!shown && storage && <UnitFront type={u.type} w={w} h={h} d={d} slots={slots} />}
        {shown && (
          <OpenUnit
            type={u.type}
            w={w}
            h={h}
            d={d}
            color={color}
            slots={slots}
            open={open}
            activeSectionId={selectedSectionId}
            items={items}
            onClick={onClick}
            onClosed={() => setShown(false)}
          />
        )}

        {storage &&
          slots
            // Racks behind the doors only show while the unit is open, set back inside it.
            .filter((s) => s.section.kind === 'drawer' && (!s.inner || shown))
            .map(({ section, center, size, inner: back }) => (
              <Drawer
                key={section.id}
                at={[center[0], center[1], back ? d / 2 - 0.05 : d / 2]}
                size={size}
                active={section.id === selectedSectionId}
                out={open && section.id === selectedSectionId}
                items={open && section.id === selectedSectionId ? items.filter((i) => i.sectionId === section.id) : []}
                onClick={(e) => onClick(e, section.id)}
              />
            ))}
      </group>

      {selected && editMode && (
        <UnitHandles key={unit.id + unit.version} unit={unit} shown={u} onPreview={setLive} onCommit={commitResize} onCancel={() => setLive(null)} />
      )}
    </group>
  )
}

/** Fade every material under `g` to `k` of its own opacity (glass keeps its own transparency). */
function applyFade(g: THREE.Object3D, k: number) {
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (!m || Array.isArray(m)) return
    const ud = m.userData as { baseOpacity?: number; baseTransparent?: boolean }
    if (ud.baseOpacity === undefined) {
      ud.baseOpacity = m.opacity
      ud.baseTransparent = m.transparent
    }
    const faded = k < 0.999
    m.opacity = ud.baseOpacity * k
    if (m.transparent !== (faded || !!ud.baseTransparent)) {
      m.transparent = faded || !!ud.baseTransparent
      m.needsUpdate = true
    }
    m.depthWrite = !faded && !ud.baseTransparent
  })
}

/** A bench: worktop on two end panels, so it stands on the floor rather than floating. */
function Bench({ w, h, d, color, onClick }: { w: number; h: number; d: number; color: string; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const leg = new THREE.Color(color).multiplyScalar(0.86).getStyle()
  return (
    <group>
      <RoundedBox args={[w, 0.04, d]} radius={0.01} smoothness={2} bevelSegments={2} position={[0, h - 0.02, 0]} onClick={onClick} castShadow receiveShadow>
        <meshStandardMaterial color={color} roughness={0.7} />
      </RoundedBox>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (w / 2 - 0.04), (h - 0.04) / 2, 0]} onClick={onClick} castShadow>
          <boxGeometry args={[0.04, h - 0.04, Math.max(0.05, d - 0.1)]} />
          <meshStandardMaterial color={leg} roughness={0.8} />
        </mesh>
      ))}
    </group>
  )
}

/** A drawer front; the chosen one glows, and slides out (with its tray) while the unit is open. */
function Drawer({ at, size, active, out, items, onClick }: {
  at: [number, number, number]
  size: [number, number, number]
  active: boolean
  out: boolean
  items: Item[]
  onClick: (e: ThreeEvent<MouseEvent>) => void
}) {
  const [sw, sh, sd] = size
  const ref = useRef<THREE.Group>(null)
  const pos = useRef(0)
  const invalidate = useThree((s) => s.invalidate)
  const travel = sd * 0.6
  useFrame((_, dt) => {
    const to = out ? travel : 0
    const v = reducedMotion() ? to : damp(pos.current, to, 9, dt)
    pos.current = Math.abs(v - to) < 1e-4 ? to : v
    if (ref.current) ref.current.position.z = pos.current
    if (pos.current !== to) invalidate()
  })
  return (
    <group position={at}>
      <group ref={ref}>
        <mesh position={[0, 0, 0.012]} onClick={onClick}>
          <boxGeometry args={[sw - 0.02, sh - 0.025, 0.02]} />
          <meshStandardMaterial
            color={active ? '#f8dbe1' : '#f8f7f4'}
            emissive={active ? CRIMSON : '#000000'}
            emissiveIntensity={active ? 0.16 : 0}
            roughness={0.8}
          />
        </mesh>
        <group position={[0, 0, 0.012]}>
          <DrawerHandle w={sw} h={sh} />
        </group>
        {/* Tray behind the front, seen once it slides out */}
        {(out || pos.current > 0) && (
          <group position={[0, -sh / 2 + 0.02, -sd / 2]}>
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[sw - 0.05, 0.012, sd - 0.02]} />
              <meshStandardMaterial color="#e4dfd6" roughness={0.85} />
            </mesh>
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * (sw / 2 - 0.03), sh * 0.3, 0]}>
                <boxGeometry args={[0.012, sh * 0.6, sd - 0.02]} />
                <meshStandardMaterial color="#e4dfd6" roughness={0.85} />
              </mesh>
            ))}
            {/* What is in it, on the tray floor and back from the front panel (ShelfItems expects the slot centre) */}
            <group position={[0, sh / 2 - 0.01, -sd * 0.22]}>
              <ShelfItems items={items} sw={sw - 0.06} sh={sh} sd={sd - 0.04} />
            </group>
          </group>
        )}
      </group>
    </group>
  )
}

type Grip = 'move' | 'left' | 'right' | 'front' | 'back' | 'height'
const HANDLE = '#1f7b87'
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

