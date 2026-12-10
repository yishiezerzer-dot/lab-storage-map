import { CameraControls, Grid } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useTheme } from '@/app/theme'
import { useStore } from '@/data/store'
import { roomsBounds, slotLayout, toWorld, unitFront, type Vec3 } from './geometry'
import { Room } from './Room'
import { EditorShortcuts } from './EditorShortcuts'
import { StorageUnit } from './StorageUnit'
import { LabelLayer, LabelProjector } from './Labels'

const FOV = 45

export function LabScene() {
  const db = useStore((s) => s.db)
  const rooms = useMemo(() => new Map(db.rooms.map((r) => [r.id, r])), [db.rooms])
  // Dark mode: the lab model stays as it is, on a dark floor grid.
  const dark = useTheme((s) => s.theme) === 'dark'

  return (
    <div className="absolute inset-0">
    <Canvas
      camera={{ position: [8, 18, 22], fov: FOV, near: 0.1, far: 200 }}
      dpr={[1, 2]}
      // A click on empty floor (not a drag of the view) deselects, as in any editor.
      onPointerMissed={(e) => e.type === 'click' && !useStore.getState().roomTool && useStore.getState().select(null)}
    >
      <color attach="background" args={[dark ? '#121920' : '#f4f5f7']} />
      <hemisphereLight args={['#ffffff', '#d5dae0', 1.1]} />
      <directionalLight position={[6, 14, 8]} intensity={1.3} />
      <directionalLight position={[-8, 6, -4]} intensity={0.35} />
      <Grid
        position={[0, -0.03, 0]}
        infiniteGrid
        cellSize={0.5}
        sectionSize={2}
        cellColor={dark ? '#1d2731' : '#e3e6ea'}
        sectionColor={dark ? '#283542' : '#d3d8de'}
        fadeDistance={70}
        fadeStrength={1.5}
      />
      {db.rooms
        .filter((room) => !room.partOf)
        .map((room) => (
          <Room key={room.id} room={room} pieces={db.rooms.filter((p) => p.partOf === room.id)} />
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
      <EditorShortcuts />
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

  // First time there is a layout, frame all rooms, or the shelf/cabinet still chosen (back from an item's page).
  useEffect(() => {
    if (!hasRooms) return
    const { selectedUnitId, selectedSectionId } = useStore.getState()
    if (selectedSectionId) flyTo('section', selectedSectionId)
    else if (selectedUnitId) flyTo('unit', selectedUnitId)
    else flyTo('overview')
  }, [hasRooms, flyTo])

  useEffect(() => {
    if (!controls || !focus || size.width === 0 || size.height === 0) return
    const { db } = useStore.getState()
    const animate = true

    if (focus.kind === 'overview') {
      const b = roomsBounds(db.rooms)
      const cx = (b.minX + b.maxX) / 2
      const cz = (b.minZ + b.maxZ) / 2
      // Landscape: look at the lab side-on. Portrait (phones): look down the main lab from the entrance.
      const portrait = size.width < size.height
      const across = portrait ? b.maxZ - b.minZ : b.maxX - b.minX // runs left-right on screen
      const along = portrait ? b.maxX - b.minX : b.maxZ - b.minZ // runs up-down on screen
      const span = Math.max(along, across / (size.width / size.height)) * 1.4
      const dist = span / 2 / Math.tan(((FOV / 2) * Math.PI) / 180)
      void controls.setFocalOffset(0, 0, 0, animate)
      if (portrait) void controls.setLookAt(cx - dist * 0.62, dist * 0.75, cz, cx, 0, cz, animate)
      else void controls.setLookAt(cx, dist * 0.75, cz + dist * 0.62, cx, 0, cz, animate)
      return
    }

    // A unit or a section of one.
    const section = focus.kind === 'section' ? db.sections.find((s) => s.id === focus.id) : undefined
    const unit = db.units.find((u) => u.id === (section ? section.unitId : focus.id))
    const room = unit && db.rooms.find((r) => r.id === unit.roomId)
    if (!unit || !room) return

    // What must fit on screen: the whole unit, or a band around the chosen shelf/drawer.
    let target: Vec3
    let fitH: number
    if (section) {
      const slot = slotLayout(unit, db.sections).find((s) => s.section.id === section.id)
      target = toWorld(unit, room, slot ? slot.center : [0, unit.height / 2, 0])
      fitH = Math.max((slot?.size[1] ?? 0.4) * 2.5, 0.8)
    } else {
      target = toWorld(unit, room, [0, unit.height / 2, 0])
      fitH = unit.height
    }
    const fitW = unit.width

    // The panel covers part of the screen: right-hand panel on desktop, bottom sheet on phones.
    // Fit the target into the free part, then shift the view so it sits in the middle of it.
    const aspect = size.width / size.height
    const desktop = size.width >= 768
    const freeW = desktop ? 1 - Math.min(400 / size.width, 0.45) : 1
    const freeH = desktop ? 1 : 0.45
    const tanHalf = Math.tan(((FOV / 2) * Math.PI) / 180)
    const needH = Math.max((fitH * 1.7) / freeH, (fitW * 1.8) / (aspect * freeW))
    const dist = Math.max(needH / 2 / tanHalf, 1.6)

    const [fx, , fz] = unitFront(unit)
    const pos = new THREE.Vector3(target[0] + fx * dist, target[1] + dist * 0.45, target[2] + fz * dist)
    const visH = 2 * dist * tanHalf
    const offX = (visH * aspect * (1 - freeW)) / 2
    const offY = (visH * (1 - freeH)) / 2 // camera-controls: +y here moves the scene up on screen
    void controls.setFocalOffset(offX, offY, 0, animate)
    void controls.setLookAt(pos.x, pos.y, pos.z, target[0], target[1], target[2], animate)
  }, [focus, controls, size.width, size.height])

  return null
}
