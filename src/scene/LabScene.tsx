import { CameraControls, Grid } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useStore } from '@/data/store'
import { roomsBounds, slotLayout, toWorld, unitFront, type Vec3 } from './geometry'
import { Room } from './Room'
import { StorageUnit } from './StorageUnit'
import { LabelLayer, LabelProjector } from './Labels'

const FOV = 45

export function LabScene() {
  const db = useStore((s) => s.db)
  const rooms = useMemo(() => new Map(db.rooms.map((r) => [r.id, r])), [db.rooms])

  return (
    <div className="absolute inset-0">
    <Canvas camera={{ position: [8, 18, 22], fov: FOV, near: 0.1, far: 200 }} dpr={[1, 2]}>
      <color attach="background" args={['#f4f5f7']} />
      <hemisphereLight args={['#ffffff', '#d5dae0', 1.1]} />
      <directionalLight position={[6, 14, 8]} intensity={1.3} />
      <directionalLight position={[-8, 6, -4]} intensity={0.35} />
      <Grid
        position={[0, -0.03, 0]}
        infiniteGrid
        cellSize={0.5}
        sectionSize={2}
        cellColor="#e3e6ea"
        sectionColor="#d3d8de"
        fadeDistance={70}
        fadeStrength={1.5}
      />
      {db.rooms.map((room) => (
        <Room key={room.id} room={room} />
      ))}
      {db.units.map((unit) => {
        const room = rooms.get(unit.roomId)
        return room ? <StorageUnit key={unit.id} unit={unit} room={room} sections={db.sections} /> : null
      })}
      <CameraControls
        makeDefault
        minDistance={1}
        maxDistance={60}
        maxPolarAngle={Math.PI * 0.47}
        dollyToCursor
        smoothTime={0.35}
      />
      <CameraRig />
      <LabelProjector />
    </Canvas>
    <LabelLayer />
    </div>
  )
}

/** Turns focus requests from the store into smooth camera moves. */
function CameraRig() {
  const controls = useThree((s) => s.controls) as unknown as CameraControls | null
  const size = useThree((s) => s.size)
  const focus = useStore((s) => s.focus)
  const hasRooms = useStore((s) => s.db.rooms.length > 0)
  const { flyTo } = useStore.getState()

  // First time there is a layout, frame all rooms.
  useEffect(() => {
    if (hasRooms) flyTo('overview')
  }, [hasRooms, flyTo])

  useEffect(() => {
    if (!controls || !focus || size.width === 0 || size.height === 0) return
    const { db } = useStore.getState()
    const animate = true

    if (focus.kind === 'overview') {
      const b = roomsBounds(db.rooms)
      const cx = (b.minX + b.maxX) / 2
      const cz = (b.minZ + b.maxZ) / 2
      const span = Math.max(b.maxX - b.minX, (b.maxZ - b.minZ) * (size.width / size.height))
      const dist = (span / 2 / Math.tan(((FOV / 2) * Math.PI) / 180)) * 0.92
      void controls.setFocalOffset(0, 0, 0, animate)
      void controls.setLookAt(cx, dist * 0.75, cz + dist * 0.62, cx, 0, cz, animate)
      return
    }

    // A unit or a section of one.
    const section = focus.kind === 'section' ? db.sections.find((s) => s.id === focus.id) : undefined
    const unit = db.units.find((u) => u.id === (section ? section.unitId : focus.id))
    const room = unit && db.rooms.find((r) => r.id === unit.roomId)
    if (!unit || !room) return

    let target: Vec3
    let extent: number
    if (section) {
      const slot = slotLayout(unit, db.sections).find((s) => s.section.id === section.id)
      target = toWorld(unit, room, slot ? slot.center : [0, unit.height / 2, 0])
      extent = Math.max(unit.width, 0.9)
    } else {
      target = toWorld(unit, room, [0, unit.height / 2, 0])
      extent = Math.max(unit.width, unit.height)
    }
    const [fx, , fz] = unitFront(unit)
    const dist = extent * 1.45 + 1.2
    const pos = new THREE.Vector3(target[0] + fx * dist, target[1] + dist * 0.45, target[2] + fz * dist)

    // Keep the target clear of the panel: right-hand panel on desktop, bottom sheet on phones.
    const visH = 2 * dist * Math.tan(((FOV / 2) * Math.PI) / 180)
    const visW = visH * (size.width / size.height)
    const desktop = size.width >= 768
    const offX = desktop ? (visW * Math.min(400 / size.width, 0.45)) / 2 : 0
    const offY = desktop ? 0 : -(visH * 0.5) / 2
    void controls.setFocalOffset(offX, offY, 0, animate)
    void controls.setLookAt(pos.x, pos.y, pos.z, target[0], target[1], target[2], animate)
  }, [focus, controls, size.width, size.height])

  return null
}
