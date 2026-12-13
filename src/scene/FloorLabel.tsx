// A room's name painted on its floor, like the lettering on an architect's model. It turns with the
// view (always readable left to right) and sits on the largest free patch of floor. Clicking it
// flies into the room.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useStore } from '@/data/store'
import type { Room, Snapshot } from '@/data/types'
import { labelSpot, type Spot } from './labelSpot'
import { outlineWalls, roomRect, unitElevation, unitFootprint, worldRects } from './geometry'

const FONT = '600 120px Rubik, Heebo, sans-serif'
const PX = 120
const INK = 'rgba(112, 104, 94, 0.78)'

function measure(text: string) {
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.font = FONT
  ctx.letterSpacing = '10px'
  return ctx.measureText(text).width + 20
}

export interface RoomSpots {
  text: string
  aspect: number
  alongX: Spot | null
  alongZ: Spot | null
  /** Boxes of what stands in the room, to tell when the lettering is hidden from the camera. */
  boxes: THREE.Box3[]
}

const cache = new WeakMap<Snapshot, Map<string, RoomSpots>>()

/** Floor spots for every room's name (both text directions), computed once per data change. */
export function roomLabelSpots(db: Snapshot): Map<string, RoomSpots> {
  const hit = cache.get(db)
  if (hit) return hit
  const out = new Map<string, RoomSpots>()
  // Everything that can hide lettering from the camera: every unit and every wall in the lab.
  const byId = new Map(db.rooms.map((r) => [r.id, r]))
  const all: THREE.Box3[] = db.units.flatMap((u) => {
    const room = byId.get(u.roomId)
    if (!room) return []
    const b = unitFootprint(u, room)
    const y = unitElevation(u)
    return [new THREE.Box3(new THREE.Vector3(b.x, y, b.z), new THREE.Vector3(b.x + b.w, y + u.height, b.z + b.d))]
  })
  const placed = worldRects(db.rooms)
  for (const top of db.rooms.filter((r) => !r.partOf)) {
    const rects = placed.filter((_, i) => db.rooms[i].id === top.id || db.rooms[i].partOf === top.id)
    for (const [x1, z1, x2, z2] of outlineWalls(rects))
      all.push(new THREE.Box3(new THREE.Vector3(Math.min(x1, x2) - 0.04, 0, Math.min(z1, z2) - 0.04), new THREE.Vector3(Math.max(x1, x2) + 0.04, 0.34, Math.max(z1, z2) + 0.04)))
  }
  for (const room of db.rooms.filter((r) => !r.partOf)) {
    const text = room.name.toUpperCase()
    const rects = db.rooms.filter((r) => r.id === room.id || r.partOf === room.id).map((r) => roomRect(r, room))
    const blocked = db.units.filter((u) => u.roomId === room.id).map((u) => unitFootprint(u, room))
    const boxes = all
    const aspect = measure(text) / (PX * 1.3)
    out.set(room.id, { text, aspect, alongX: labelSpot(rects, blocked, aspect), alongZ: labelSpot(rects, blocked, aspect, true), boxes })
  }
  // Measured with a stand-in font until the heading font arrives: keep those only until then.
  if (document.fonts?.check(FONT) ?? true) cache.set(db, out)
  return out
}

/** Resolves once the lettering font is ready (the spots are then measured again). */
export const labelFontReady = (): Promise<unknown> => document.fonts?.load(FONT) ?? Promise.resolve()

/** Which way "left to right" runs on screen, snapped to the floor's axes: 'x' or 'z', with a sign. */
const right = new THREE.Vector3()
function screenRight(camera: THREE.Camera): { axis: 'x' | 'z'; sign: 1 | -1 } {
  right.setFromMatrixColumn(camera.matrixWorld, 0)
  return Math.abs(right.x) >= Math.abs(right.z) ? { axis: 'x', sign: right.x >= 0 ? 1 : -1 } : { axis: 'z', sign: right.z >= 0 ? 1 : -1 }
}

const probe = new THREE.Ray()
const at = new THREE.Vector3()
const hitAt = new THREE.Vector3()
/** Share of points along the lettering that something in the room hides from the camera. */
function hiddenShare(camera: THREE.Camera, spot: Spot, axis: 'x' | 'z', spots: RoomSpots) {
  const half = (spot.h * spots.aspect) / 2
  let hidden = 0
  const n = 9
  for (let i = 0; i < n; i++) {
    const t = -half * 0.97 + (i / (n - 1)) * 2 * half * 0.97
    at.set(axis === 'x' ? spot.cx + t : spot.cx, 0.01, axis === 'x' ? spot.cz : spot.cz + t)
    probe.origin.copy(camera.position)
    probe.direction.copy(at).sub(camera.position)
    const dist = probe.direction.length()
    probe.direction.normalize()
    if (spots.boxes.some((b) => probe.intersectBox(b, hitAt) && hitAt.distanceTo(camera.position) < dist - 0.05)) hidden++
  }
  return hidden / n
}

/** Fallback test for the DOM labels: is this room's name on the floor in the current view? */
export const floorLabelShown = new Set<string>()

export function FloorLabel({ room, spots }: { room: Room; spots: RoomSpots }) {
  const group = useRef<THREE.Group>(null)
  const mesh = useRef<THREE.Mesh>(null)
  const invalidate = useThree((s) => s.invalidate)

  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [])

  useEffect(() => {
    let live = true
    const draw = () => {
      if (!live) return
      const canvas = texture.image as HTMLCanvasElement
      const w = Math.ceil(spots.aspect * PX * 1.3)
      canvas.width = w
      canvas.height = Math.ceil(PX * 1.3)
      const ctx = canvas.getContext('2d')!
      ctx.font = FONT
      ctx.letterSpacing = '10px'
      // The patch was sized before the heading font loaded: shrink to fit if it came out wider.
      const tw = ctx.measureText(spots.text).width
      if (tw > w - 20) ctx.font = FONT.replace(String(PX) + 'px', Math.floor((PX * (w - 20)) / tw) + 'px')
      ctx.fillStyle = INK
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(spots.text, w / 2, canvas.height / 2 + 6)
      texture.needsUpdate = true
      invalidate()
    }
    draw()
    // Redraw once the heading font has loaded, if it had not yet.
    void document.fonts?.load(FONT).then(draw)
    return () => {
      live = false
    }
  }, [spots.text, spots.aspect, texture, invalidate])

  useEffect(() => () => texture.dispose(), [texture])

  useFrame(({ camera }) => {
    const g = group.current
    if (!g) return
    const { axis, sign } = screenRight(camera)
    const spot = axis === 'x' ? spots.alongX : spots.alongZ
    // Partly hidden behind cabinets from this angle (a low view along the lab): use the floating label.
    const shown = !!spot && hiddenShare(camera, spot, axis, spots) === 0
    g.visible = shown
    if (spot && shown) {
      floorLabelShown.add(room.id)
      g.position.set(spot.cx, 0.004, spot.cz)
      // Local +x (the text's reading direction) onto the screen's right.
      g.rotation.y = axis === 'x' ? (sign > 0 ? 0 : Math.PI) : sign > 0 ? -Math.PI / 2 : Math.PI / 2
      mesh.current!.scale.set(spot.h * spots.aspect, spot.h, 1)
    } else floorLabelShown.delete(room.id)
  })

  return (
    <group ref={group}>
      <mesh
        ref={mesh}
        rotation-x={-Math.PI / 2}
        onClick={(e) => {
          if (e.delta > 4 || useStore.getState().editMode) return
          e.stopPropagation()
          useStore.getState().flyTo('room', room.id)
        }}
        onPointerOver={() => !useStore.getState().editMode && (document.body.style.cursor = 'pointer')}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <planeGeometry />
        <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
    </group>
  )
}
