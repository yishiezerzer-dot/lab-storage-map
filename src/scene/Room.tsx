import { useThree, type ThreeEvent } from '@react-three/fiber'
import type { CameraControls } from '@react-three/drei'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import type { Op } from '@/data/ops'
import { useStore } from '@/data/store'
import type { Room as RoomT } from '@/data/types'
import { outlineWalls, roomRect, snap, type Rect } from './geometry'
import { WALL_COLOR, WALL_TOP } from './style'

const WALL_H = 0.32
const WALL_T = 0.08
const MIN = 0.5
const HANDLE = '#1f7b87'
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const r2 = (v: number) => +v.toFixed(2)

type Grip = 'move' | 'w' | 'e' | 'n' | 's'

/** A room: its own rectangle plus any extra pieces, walled along their joint outline. */
export function Room({ room, pieces, tint }: { room: RoomT; pieces: RoomT[]; tint: string }) {
  const editing = useStore((s) => s.editMode && s.roomTool)
  const [preview, setPreview] = useState<{ id: string; rect: Rect } | null>(null)
  const parts = [room, ...pieces]
  const rects = parts.map((p) => (preview?.id === p.id ? preview.rect : roomRect(p, room)))

  const commit = async (part: RoomT, rect: Rect) => {
    const { db, mutate } = useStore.getState()
    const ops: Op[] = []
    if (!part.partOf) {
      ops.push({ type: 'upsert', entity: 'rooms', record: { ...part, x: rect.x, z: rect.z, width: rect.w, depth: rect.d } })
      // Resizing from the near side moves the corner; shift contents back so they stay put in the lab.
      const dx = r2(rect.x - part.x)
      const dz = r2(rect.z - part.z)
      const resized = rect.w !== part.width || rect.d !== part.depth
      if (resized && (dx || dz)) {
        for (const u of db.units.filter((u) => u.roomId === part.id)) {
          ops.push({ type: 'upsert', entity: 'units', record: { ...u, x: r2(u.x - dx), z: r2(u.z - dz) } })
        }
        for (const p of pieces) {
          ops.push({ type: 'upsert', entity: 'rooms', record: { ...p, x: r2(p.x - dx), z: r2(p.z - dz) } })
        }
      }
    } else {
      ops.push({
        type: 'upsert',
        entity: 'rooms',
        record: { ...part, x: r2(rect.x - room.x), z: r2(rect.z - room.z), width: rect.w, depth: rect.d },
      })
    }
    await mutate(ops.length === 1 ? ops[0] : { type: 'batch', ops })
    setPreview(null)
  }

  return (
    <group>
      {rects.map((r, i) => (
        <mesh key={parts[i].id} position={[r.x + r.w / 2, -0.01, r.z + r.d / 2]} receiveShadow>
          <boxGeometry args={[r.w, 0.02, r.d]} />
          <meshStandardMaterial color={tint} roughness={0.95} />
        </mesh>
      ))}
      {outlineWalls(rects).map(([x1, z1, x2, z2], i) => {
        const sx = Math.abs(x2 - x1) + WALL_T
        const sz = Math.abs(z2 - z1) + WALL_T
        return (
          <group key={i} position={[(x1 + x2) / 2, 0, (z1 + z2) / 2]}>
            <mesh position={[0, WALL_H / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[sx, WALL_H, sz]} />
              <meshStandardMaterial color={WALL_COLOR} roughness={0.9} />
            </mesh>
            {/* Darker cap, as on a cut-away architectural model */}
            <mesh position={[0, WALL_H + 0.006, 0]}>
              <boxGeometry args={[sx, 0.012, sz]} />
              <meshStandardMaterial color={WALL_TOP} roughness={0.9} />
            </mesh>
          </group>
        )
      })}
      {editing &&
        parts.map((p, i) => (
          <Handles
            key={p.id + p.version}
            rect={rects[i]}
            onPreview={(rect) => setPreview({ id: p.id, rect })}
            onCommit={(rect) => void commit(p, rect)}
            onCancel={() => setPreview(null)}
          />
        ))}
    </group>
  )
}

/** Edit mode: a ball to move the rectangle and a bar on each side to resize it (10 cm snap).
 *  Drawn on top of everything so cabinets never hide them. */
function Handles({
  rect,
  onPreview,
  onCommit,
  onCancel,
}: {
  rect: Rect
  onPreview: (r: Rect) => void
  onCommit: (r: Rect) => void
  onCancel: () => void
}) {
  const controls = useThree((s) => s.controls) as unknown as CameraControls | null
  const drag = useRef<{ grip: Grip; start: Rect; hx: number; hz: number; last: Rect } | null>(null)
  const [active, setActive] = useState<Grip | null>(null)
  const hit = new THREE.Vector3()
  const { x, z, w, d } = rect
  const y = WALL_H + 0.12

  const resize = (g: Grip, s: Rect, dx: number, dz: number): Rect => {
    switch (g) {
      case 'move':
        return { ...s, x: r2(s.x + dx), z: r2(s.z + dz) }
      case 'w': {
        const k = Math.min(dx, s.w - MIN)
        return { ...s, x: r2(s.x + k), w: r2(s.w - k) }
      }
      case 'e':
        return { ...s, w: r2(Math.max(MIN, s.w + dx)) }
      case 'n': {
        const k = Math.min(dz, s.d - MIN)
        return { ...s, z: r2(s.z + k), d: r2(s.d - k) }
      }
      case 's':
        return { ...s, d: r2(Math.max(MIN, s.d + dz)) }
    }
  }

  const bind = (grip: Grip) => ({
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      if (!e.ray.intersectPlane(floor, hit)) return
      e.stopPropagation()
      ;(e.target as Element).setPointerCapture(e.pointerId)
      drag.current = { grip, start: rect, hx: hit.x, hz: hit.z, last: rect }
      setActive(grip)
      if (controls) controls.enabled = false
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      const g = drag.current
      if (!g || !e.ray.intersectPlane(floor, hit)) return
      e.stopPropagation()
      g.last = resize(g.grip, g.start, snap(hit.x - g.hx), snap(hit.z - g.hz))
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
      const s = g.start
      const changed = g.last.x !== s.x || g.last.z !== s.z || g.last.w !== s.w || g.last.d !== s.d
      if (changed) onCommit(g.last)
      else onCancel()
    },
    onPointerOver: () => (document.body.style.cursor = grip === 'move' ? 'move' : 'grab'),
    onPointerOut: () => (document.body.style.cursor = ''),
  })

  const bar = (grip: Grip, px: number, pz: number, alongX: boolean) => (
    <mesh position={[px, y, pz]} renderOrder={10} {...bind(grip)}>
      <boxGeometry args={alongX ? [Math.min(1, w * 0.5), 0.14, 0.24] : [0.24, 0.14, Math.min(1, d * 0.5)]} />
      <meshBasicMaterial color={HANDLE} transparent depthTest={false} opacity={active === grip ? 1 : 0.8} />
    </mesh>
  )

  return (
    <group>
      {bar('n', x + w / 2, z, true)}
      {bar('s', x + w / 2, z + d, true)}
      {bar('w', x, z + d / 2, false)}
      {bar('e', x + w, z + d / 2, false)}
      <mesh position={[x + Math.min(0.6, w / 2), y, z + Math.min(0.6, d / 2)]} renderOrder={10} {...bind('move')}>
        <sphereGeometry args={[0.2, 20, 14]} />
        <meshBasicMaterial color={HANDLE} transparent depthTest={false} opacity={active === 'move' ? 1 : 0.8} />
      </mesh>
    </group>
  )
}
