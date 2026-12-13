import { CameraControls, Grid } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { EffectComposer, N8AO, Outline, Selection } from '@react-three/postprocessing'
import { BlendFunction, KernelSize } from 'postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useTheme } from '@/app/theme'
import { useStore } from '@/data/store'
import { roomsBounds, slotLayout, toWorld, unitFront, worldRects, type Vec3 } from './geometry'
import { Room } from './Room'
import { EditorShortcuts } from './EditorShortcuts'
import { FloorLabel, labelFontReady, roomLabelSpots } from './FloorLabel'
import { focusTarget, StorageUnit } from './StorageUnit'
import { LabelLayer, LabelProjector } from './Labels'
import { FLOOR_TINTS, intro, INTRO_RISE, INTRO_SPREAD, reducedMotion, TEAL } from './style'

const FOV = 45
const SMOOTH = 0.35
const INTRO_SMOOTH = 0.9

export function LabScene() {
  const db = useStore((s) => s.db)
  const rooms = useMemo(() => new Map(db.rooms.map((r) => [r.id, r])), [db.rooms])
  const topRooms = db.rooms.filter((r) => !r.partOf)
  const [fontReady, setFontReady] = useState(0)
  useEffect(() => void labelFontReady().then(() => setFontReady(1)), [])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- remeasure once the lettering font is in
  const spots = useMemo(() => roomLabelSpots(db), [db, fontReady])
  // Dark mode: the lab model stays as it is, on a dark floor grid.
  const dark = useTheme((s) => s.theme) === 'dark'
  // Weak devices (or a falling frame rate) drop the soft shading and the extra resolution.
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const [low, setLow] = useState(false)

  // Intro order: units rise from the entrance (the far +x end) inwards.
  const b = roomsBounds(db.rooms)
  const span = Math.max(1, b.maxX - b.minX)

  return (
    <div className="absolute inset-0">
      <Canvas
        frameloop="demand"
        shadows={!low}
        camera={{ position: [8, 18, 22], fov: FOV, near: 0.1, far: 200 }}
        dpr={low ? 1 : [1, phone ? 1.5 : 2]}
        gl={{ antialias: false, stencil: false }}
        // Neutral tone mapping keeps whites white and colours true (the filmic default greys them).
        onCreated={({ gl }) => void (gl.toneMapping = THREE.NeutralToneMapping)}
        // A click on empty floor (not a drag of the view) deselects, as in any editor.
        onPointerMissed={(e) => e.type === 'click' && !useStore.getState().roomTool && useStore.getState().select(null)}
      >
        <QualityProbe onSlow={() => setLow(true)} />
        <color attach="background" args={[dark ? '#121920' : '#e8e4dd']} />
        <hemisphereLight args={['#ffffff', '#cfc6b8', 1.35]} />
        <directionalLight
          position={[7, 15, 9]}
          intensity={1.9}
          color="#fff7ec"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
          shadow-camera-left={-14}
          shadow-camera-right={14}
          shadow-camera-top={14}
          shadow-camera-bottom={-14}
          shadow-camera-far={50}
        />
        <directionalLight position={[-8, 6, -4]} intensity={0.35} />
        <Grid
          position={[0, -0.03, 0]}
          infiniteGrid
          cellSize={0.5}
          sectionSize={2}
          cellColor={dark ? '#1d2731' : '#e0dbd3'}
          sectionColor={dark ? '#283542' : '#d6d0c6'}
          fadeDistance={70}
          fadeStrength={1.5}
        />
        <Selection>
          {topRooms.map((room, i) => (
            <Room key={room.id} room={room} pieces={db.rooms.filter((p) => p.partOf === room.id)} tint={FLOOR_TINTS[i % FLOOR_TINTS.length]} />
          ))}
          {topRooms.map((room) => {
            const s = spots.get(room.id)
            return s ? <FloorLabel key={room.id} room={room} spots={s} /> : null
          })}
          {db.units.map((unit) => {
            const room = rooms.get(unit.roomId)
            if (!room) return null
            const delay = (INTRO_SPREAD * (b.maxX - (room.x + unit.x))) / span
            return <StorageUnit key={unit.id} unit={unit} room={room} sections={db.sections} introDelay={delay} />
          })}
          <EffectComposer autoClear={false} multisampling={low ? 0 : 4}>
            <N8AO aoRadius={0.8} distanceFalloff={0.7} intensity={low ? 0 : 3} quality={phone ? 'performance' : 'medium'} halfRes={phone} enabled={!low} />
            <Outline
              visibleEdgeColor={TEAL}
              hiddenEdgeColor={TEAL}
              edgeStrength={4}
              blur
              kernelSize={KernelSize.VERY_SMALL}
              xRay={false}
              blendFunction={BlendFunction.ALPHA}
            />
          </EffectComposer>
        </Selection>
        <CameraControls makeDefault minDistance={1} maxDistance={60} maxPolarAngle={Math.PI * 0.47} dollyToCursor smoothTime={SMOOTH} />
        <CameraRig />
        <RedrawOnChange />
        <EditorShortcuts />
        <LabelProjector />
      </Canvas>
      <LabelLayer />
    </div>
  )
}

/** Watches the frame rate once, while the first camera glide runs (the only time frames come back to
 *  back on their own): if this device can't keep up, the soft shading and extra resolution go. */
function QualityProbe({ onSlow }: { onSlow: () => void }) {
  const samples = useRef<number[]>([])
  const done = useRef(false)
  useFrame((_, dt) => {
    if (done.current || dt > 0.25) return // a gap means the scene was idle, not slow
    samples.current.push(dt)
    if (samples.current.length < 45) return
    done.current = true
    const sorted = [...samples.current].sort((a, b) => a - b)
    if (sorted[Math.floor(sorted.length / 2)] > 1 / 28) onSlow()
  })
  return null
}

/** The scene draws only when something changes: any change in the store (hover, selection, data,
 *  edit mode) asks for a fresh frame; animations ask for their own while they run. */
function RedrawOnChange() {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => useStore.subscribe(() => invalidate()), [invalidate])
  const theme = useTheme((s) => s.theme)
  useEffect(() => invalidate(), [theme, invalidate])
  return null
}

/** Turns focus requests from the store into smooth camera moves. */
function CameraRig() {
  const controls = useThree((s) => s.controls) as unknown as CameraControls | null
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  const focus = useStore((s) => s.focus)
  const hasRooms = useStore((s) => s.db.rooms.length > 0)
  const { flyTo } = useStore.getState()

  // First time there is a layout: the intro (once per visit), then frame all rooms, or the
  // shelf/cabinet still chosen (back from an item's page).
  useEffect(() => {
    if (!hasRooms || !controls || size.width === 0) return
    const { selectedUnitId, selectedSectionId, db } = useStore.getState()
    if (!intro.played && !selectedUnitId && !reducedMotion()) {
      intro.played = true
      // Start high above the middle of the lab, then glide down into the usual view.
      const bb = roomsBounds(db.rooms)
      const cx = (bb.minX + bb.maxX) / 2
      const cz = (bb.minZ + bb.maxZ) / 2
      const high = Math.max(bb.maxX - bb.minX, bb.maxZ - bb.minZ) * 2.2
      void controls.setLookAt(cx + 0.01, high, cz + 0.6, cx, 0, cz, false)
      controls.smoothTime = INTRO_SMOOTH
      intro.start = performance.now() / 1000
      invalidate()
      const t = setTimeout(() => (controls.smoothTime = SMOOTH), (INTRO_SPREAD + INTRO_RISE + 0.6) * 1000)
      flyTo('overview')
      return () => clearTimeout(t)
    }
    intro.played = true
    if (selectedSectionId) flyTo('section', selectedSectionId)
    else if (selectedUnitId) flyTo('unit', selectedUnitId)
    else flyTo('overview')
  }, [hasRooms, controls, size.width, flyTo, invalidate])

  useEffect(() => {
    if (!controls || !focus || size.width === 0 || size.height === 0) return
    const { db } = useStore.getState()
    const animate = true

    if (focus.kind === 'overview' || focus.kind === 'room') {
      focusTarget.point = null
      focusTarget.unitId = null
      focusTarget.sights = []
      // A room is its own rectangle plus its pieces (placed relative to it, so place them all first).
      const all = worldRects(db.rooms)
      const placed = focus.kind === 'room' ? all.filter((_, i) => db.rooms[i].id === focus.id || db.rooms[i].partOf === focus.id) : all
      if (!placed.length) return
      const bb = {
        minX: Math.min(...placed.map((r) => r.x)),
        maxX: Math.max(...placed.map((r) => r.x + r.w)),
        minZ: Math.min(...placed.map((r) => r.z)),
        maxZ: Math.max(...placed.map((r) => r.z + r.d)),
      }
      const cx = (bb.minX + bb.maxX) / 2
      const cz = (bb.minZ + bb.maxZ) / 2
      // Landscape: look at the lab side-on. Portrait (phones): look down the main lab from the entrance.
      const portrait = size.width < size.height
      const across = portrait ? bb.maxZ - bb.minZ : bb.maxX - bb.minX // runs left-right on screen
      const along = portrait ? bb.maxX - bb.minX : bb.maxZ - bb.minZ // runs up-down on screen
      const spanV = Math.max(along, across / (size.width / size.height)) * (focus.kind === 'room' ? 1.25 : 1.4)
      const dist = spanV / 2 / Math.tan(((FOV / 2) * Math.PI) / 180)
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
    // An opened drawer is looked into from above, centred on its pulled-out tray.
    let drawer = false
    if (section) {
      const slot = slotLayout(unit, db.sections).find((s) => s.section.id === section.id)
      drawer = section.kind === 'drawer'
      const c: Vec3 = slot ? [...slot.center] : [0, unit.height / 2, 0]
      if (drawer && slot) c[2] = unit.depth / 2 + slot.size[2] * 0.1
      target = toWorld(unit, room, c)
      fitH = Math.max((slot?.size[1] ?? 0.4) * 2.5, 0.8)
    } else {
      target = toWorld(unit, room, [0, unit.height / 2, 0])
      fitH = unit.height
    }
    const fitW = unit.width
    focusTarget.point = new THREE.Vector3(...target)
    focusTarget.unitId = unit.id
    focusTarget.sights = []
    for (const fx of [-0.4, 0, 0.4])
      for (const fy of [0.15, 0.5, 0.85])
        focusTarget.sights.push(new THREE.Vector3(...toWorld(unit, room, [fx * unit.width, fy * unit.height, unit.depth / 2])))
    focusTarget.sights.push(new THREE.Vector3(...target))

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
    const lift = drawer ? 1.15 : 0.45
    const back = drawer ? 0.55 : 1
    const pos = new THREE.Vector3(target[0] + fx * dist * back, target[1] + dist * lift, target[2] + fz * dist * back)
    const visH = 2 * dist * tanHalf
    const offX = (visH * aspect * (1 - freeW)) / 2
    const offY = (visH * (1 - freeH)) / 2 // camera-controls: +y here moves the scene up on screen
    void controls.setFocalOffset(offX, offY, 0, animate)
    void controls.setLookAt(pos.x, pos.y, pos.z, target[0], target[1], target[2], animate)
  }, [focus, controls, size.width, size.height])

  // Nothing opened: nothing to see through.
  const selectedUnitId = useStore((s) => s.selectedUnitId)
  useEffect(() => {
    if (!selectedUnitId) {
      focusTarget.point = null
      focusTarget.unitId = null
      focusTarget.sights = []
      invalidate()
    }
  }, [selectedUnitId, invalidate])

  return null
}
