// A storage unit opened up: its doors swing open (sashes slide up, gloveboxes clear), the shelves
// show, the chosen shelf glows in the lab's crimson, and what is stored there is drawn as simple
// bottles, boxes, plates and vials. Mounted while open and while closing again.
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { useStore } from '@/data/store'
import type { Item, UnitType } from '@/data/types'
import { DIVIDER, WALL, type SlotLayout } from './geometry'
import { CRIMSON, damp, GLASS_TINTS, HANDLE, reducedMotion } from './style'

type V3 = [number, number, number]
const noRaycast = () => null
const DOOR_ANGLE = (100 * Math.PI) / 180
const SPEED = 9 // ≈ 0.3 s to open

export function OpenUnit({
  type,
  w,
  h,
  d,
  color,
  slots,
  open,
  activeSectionId,
  items,
  onClick,
  onClosed,
}: {
  type: UnitType
  w: number
  h: number
  d: number
  color: string
  slots: SlotLayout[]
  open: boolean
  activeSectionId: string | null
  items: Item[]
  onClick: (e: ThreeEvent<MouseEvent>, sectionId?: string | null) => void
  onClosed: () => void
}) {
  const invalidate = useThree((s) => s.invalidate)
  const progress = useRef(reducedMotion() ? 1 : 0)
  const doors = useRef<(THREE.Group | null)[]>([])
  const sash = useRef<THREE.Group>(null)
  const glass = useRef<THREE.MeshStandardMaterial>(null)

  const drawers = slots.filter((s) => s.section.kind === 'drawer' && !s.inner)
  const drawerTop = drawers.length ? Math.max(...drawers.map((s) => s.center[1] + s.size[1] / 2)) : 0
  const lo = drawerTop + 0.02
  const hi = h - 0.02

  // Door layout, as drawn on the closed front (UnitFront): pairs meet in the middle.
  let doorLo = lo
  let doorHi = hi
  let n = 0
  let glassDoors = false
  if (type === 'cabinet' || type === 'wall_cabinet') n = Math.max(1, Math.round(w / 0.6))
  if (type === 'fridge') {
    doorHi = hi - Math.min(0.22, (hi - lo) * 0.12)
    n = w > 0.9 ? 2 : 1
    glassDoors = true
  }
  if (type === 'freezer') {
    doorHi = hi - 0.38
    n = w > 1.3 ? 2 : 1
  }
  if (doorHi - doorLo < 0.12) n = 0
  const dw = n ? w / n : 0

  useFrame((_, dt) => {
    const target = open ? 1 : 0
    const p = reducedMotion() ? target : damp(progress.current, target, SPEED, dt)
    progress.current = Math.abs(p - target) < 0.002 ? target : p
    const e = progress.current
    const ease = e * e * (3 - 2 * e)
    doors.current.forEach((g, i) => {
      if (!g) return
      const hingeLeft = n === 1 || i % 2 === 0
      g.rotation.y = (hingeLeft ? -1 : 1) * DOOR_ANGLE * ease
    })
    if (sash.current) sash.current.position.y = ease * (h - 0.4 - Math.max(lo, 0.85)) * 0.8
    if (glass.current) glass.current.opacity = 0.75 - 0.6 * ease
    if (progress.current !== target) invalidate()
    else if (target === 0) onClosed()
  })

  // Carcass: back, sides, top and bottom. The inside reads a little darker than the outside.
  const inside = new THREE.Color(color).multiplyScalar(0.93).getStyle()
  const panels: [V3, V3][] = [
    [[0, h / 2, -d / 2 + WALL / 2], [w, h, WALL]],
    [[-w / 2 + WALL / 2, h / 2, 0], [WALL, h, d]],
    [[w / 2 - WALL / 2, h / 2, 0], [WALL, h, d]],
    [[0, h - WALL / 2, 0], [w, WALL, d]],
    [[0, WALL / 2, 0], [w, WALL, d]],
  ]
  const z = d / 2

  // Divider panels between side-by-side columns (left/right halves, freezer racks), one per band.
  const dividers: [V3, V3][] = []
  for (const kind of ['shelf', 'drawer'] as const) {
    const band = slots.filter((s) => s.section.kind === kind)
    const xs = [...new Set(band.map((s) => +(s.center[0] + s.size[0] / 2).toFixed(4)))].sort((a, b) => a - b).slice(0, -1)
    if (!xs.length) continue
    const top = Math.max(...band.map((s) => s.center[1] + s.size[1] / 2))
    const bot = Math.min(...band.map((s) => s.center[1] - s.size[1] / 2))
    for (const x of xs) dividers.push([[x + DIVIDER / 2, (top + bot) / 2, -WALL / 2], [DIVIDER, top - bot, d - WALL - 0.02]])
  }

  return (
    <group>
      {panels.map(([pos, size], i) => (
        <mesh key={i} position={pos} onClick={(e) => onClick(e)} castShadow receiveShadow>
          <boxGeometry args={size} />
          <meshStandardMaterial color={i === 0 ? inside : color} roughness={0.85} />
        </mesh>
      ))}

      {dividers.map(([pos, size], i) => (
        <mesh key={'div' + i} position={pos} onClick={(e) => onClick(e)} receiveShadow>
          <boxGeometry args={size} />
          <meshStandardMaterial color={inside} roughness={0.85} />
        </mesh>
      ))}

      {/* Hinged doors */}
      {Array.from({ length: n }, (_, i) => {
        const hingeLeft = n === 1 || i % 2 === 0
        const hx = hingeLeft ? -w / 2 + dw * i : -w / 2 + dw * (i + 1)
        const sign = hingeLeft ? 1 : -1
        const dh = doorHi - doorLo
        return (
          <group key={i} ref={(g) => void (doors.current[i] = g)} position={[hx, (doorLo + doorHi) / 2, z + 0.01]}>
            <mesh position={[(sign * dw) / 2, 0, 0]} raycast={noRaycast}>
              <boxGeometry args={[dw - 0.006, dh, 0.02]} />
              {glassDoors ? (
                <meshStandardMaterial color="#cfe6f6" transparent opacity={0.45} roughness={0.15} />
              ) : (
                <meshStandardMaterial color={color} roughness={0.85} />
              )}
            </mesh>
            <mesh position={[sign * (dw - 0.05), Math.min(0.15, dh * 0.2), 0.022]} raycast={noRaycast}>
              <boxGeometry args={[0.018, Math.min(glassDoors ? 0.3 : 0.14, dh * 0.35), 0.018]} />
              <meshStandardMaterial color={HANDLE} metalness={0.4} roughness={0.4} />
            </mesh>
          </group>
        )
      })}
      {/* Bands that stay put: the fridge's top band, the freezer's control panel */}
      {type === 'fridge' && n > 0 && (
        <Bar at={[0, (doorHi + hi) / 2, z]} size={[w - 0.04, hi - doorHi, 0.012]} color="#c4ccd4" />
      )}
      {type === 'freezer' && n > 0 && <Bar at={[0, hi - 0.3, z]} size={[w - 0.06, 0.12, 0.012]} color="#8d98a5" />}

      {/* Fume hood: the sash slides up */}
      {type === 'fume_hood' && (
        <>
          <Bar at={[0, (h - 0.4 + hi) / 2, z]} size={[w - 0.04, hi - (h - 0.4), 0.012]} color="#f2c879" />
          <group ref={sash}>
            <mesh position={[0, (Math.max(lo, 0.85) + h - 0.4) / 2, z + 0.015]} raycast={noRaycast}>
              <boxGeometry args={[w - 0.12, h - 0.4 - Math.max(lo, 0.85) - 0.04, 0.01]} />
              <meshStandardMaterial color="#cfe6f6" transparent opacity={0.4} roughness={0.15} />
            </mesh>
          </group>
        </>
      )}

      {/* Glovebox: the window clears so the inside shows */}
      {type === 'glovebox' && (
        <mesh position={[0, (h * 0.45 + hi - 0.06) / 2, z]} raycast={noRaycast}>
          <boxGeometry args={[w - 0.1, hi - 0.06 - h * 0.45, 0.008]} />
          <meshStandardMaterial ref={glass} color="#cfe6f6" transparent opacity={0.75} roughness={0.15} />
        </mesh>
      )}

      {slots
        .filter((s) => s.section.kind === 'shelf')
        .map((slot) => (
          <Shelf
            key={slot.section.id}
            slot={slot}
            active={slot.section.id === activeSectionId}
            items={items.filter((i) => i.sectionId === slot.section.id)}
            onClick={(e) => onClick(e, slot.section.id)}
          />
        ))}
    </group>
  )
}

function Bar({ at, size, color }: { at: V3; size: V3; color: string }) {
  return (
    <mesh position={at} raycast={noRaycast}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.8} />
    </mesh>
  )
}

function Shelf({ slot, active, items, onClick }: { slot: SlotLayout; active: boolean; items: Item[]; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const [sw, sh, sd] = slot.size
  return (
    <group position={slot.center}>
      {/* Board */}
      <mesh position={[0, -sh / 2 + 0.01, 0]}>
        <boxGeometry args={[sw, 0.02, sd]} />
        <meshStandardMaterial
          color={active ? '#f8dbe1' : '#ddd8d0'}
          emissive={active ? CRIMSON : '#000000'}
          emissiveIntensity={active ? 0.16 : 0}
          roughness={0.8}
        />
      </mesh>
      {/* Front lip of the chosen shelf, glowing */}
      {active && (
        <mesh position={[0, -sh / 2 + 0.022, sd / 2 - 0.006]} raycast={noRaycast}>
          <boxGeometry args={[sw, 0.012, 0.012]} />
          <meshBasicMaterial color={CRIMSON} toneMapped={false} />
        </mesh>
      )}
      {/* Click target for the whole shelf, faintly tinted when chosen */}
      <mesh onClick={onClick}>
        <boxGeometry args={[sw - 0.01, sh - 0.03, sd]} />
        <meshBasicMaterial color={CRIMSON} transparent opacity={active ? 0.07 : 0} depthWrite={false} />
      </mesh>
      <ShelfItems items={items} sw={sw} sh={sh} sd={sd} />
    </group>
  )
}

// ---- What sits on a shelf ------------------------------------------------------------------------

type Shape = 'bottle' | 'box' | 'plate' | 'vial'
const COUNTED: Record<string, Shape> = {
  bottle: 'bottle', bottles: 'bottle',
  box: 'box', boxes: 'box', pack: 'box', packs: 'box', pcs: 'box', pc: 'box', kit: 'box', kits: 'box',
  plate: 'plate', plates: 'plate',
  vial: 'vial', vials: 'vial', tube: 'vial', tubes: 'vial',
}
const CAP: Record<Shape, number> = { bottle: 6, box: 5, plate: 12, vial: 8 }

/** The shape an item is drawn as, and how many: counted units show one per piece (up to a cap),
 *  measured amounts (g, mL…) show a single container. */
export function shapeFor(item: Pick<Item, 'unit' | 'quantity'>): { shape: Shape; count: number } {
  const counted = COUNTED[item.unit.trim().toLowerCase()]
  if (!counted) return { shape: 'bottle', count: 1 }
  return { shape: counted, count: Math.max(1, Math.min(CAP[counted], Math.ceil(item.quantity) || 1)) }
}

/** Marks the groups of drawn items, so the cabinet lets pointer events through to them. */
const SHELF_ITEM = { shelfItem: true }
export const isShelfItem = (o: THREE.Object3D | null) => {
  for (let p = o; p; p = p.parent) if (p.userData.shelfItem) return true
  return false
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)

export function ShelfItems({ items, sw, sh, sd }: { items: Item[]; sw: number; sh: number; sd: number }) {
  const clear = sh - 0.04 // headroom above the board
  const bottleH = Math.min(0.2, clear * 0.8)
  const r = Math.min(0.035, bottleH * 0.22)
  const rows = sd > 0.32 ? [sd / 2 - 0.08, sd / 2 - 0.08 - Math.min(0.16, sd / 2)] : [0]
  const base = -sh / 2 + 0.02

  // Lay items left to right, one group per item, wrapping to a back row.
  const placed: { item: Item; shape: Shape; count: number; x: number; z: number; tint: string }[] = []
  let x = -sw / 2 + 0.04
  let row = 0
  const width = (shape: Shape, count: number) =>
    shape === 'plate' ? 0.13 : shape === 'box' ? count * 0.09 : shape === 'vial' ? count * 0.03 : count * (2 * r + 0.012)
  for (const item of items) {
    const { shape, count } = shapeFor(item)
    const wid = width(shape, count)
    if (x + wid > sw / 2 - 0.03) {
      row++
      x = -sw / 2 + 0.04
      if (row >= rows.length) break
    }
    placed.push({ item, shape, count, x, z: rows[row], tint: GLASS_TINTS[hash(item.id) % GLASS_TINTS.length] })
    x += wid + 0.035
  }

  return (
    <>
      {placed.map((p) => (
        <ItemShapes key={p.item.id} {...p} base={base} bottleH={bottleH} r={r} clear={clear} />
      ))}
    </>
  )
}

function ItemShapes({ item, shape, count, x, z, tint, base, bottleH, r, clear }: {
  item: Item
  shape: Shape
  count: number
  x: number
  z: number
  tint: string
  base: number
  bottleH: number
  r: number
  clear: number
}) {
  const events = {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      const v = new THREE.Vector3()
      e.eventObject.getWorldPosition(v)
      useStore.setState({ hoveredItem: { id: item.id, name: item.name, pos: [v.x, v.y + bottleH + 0.08, v.z] } })
      document.body.style.cursor = 'pointer'
    },
    onPointerOut: () => {
      if (useStore.getState().hoveredItem?.id === item.id) useStore.setState({ hoveredItem: null })
      document.body.style.cursor = ''
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      if (e.delta > 4) return
      e.stopPropagation()
      useStore.setState({ hoveredItem: null })
      location.hash = `#/${item.kind === 'product' ? 'products' : 'reagents'}/${item.id}`
    },
  }

  const glassMat = <meshStandardMaterial color={tint} roughness={0.25} metalness={0.05} transparent opacity={0.92} />
  const capMat = <meshStandardMaterial color="#3f4650" roughness={0.6} />

  if (shape === 'plate') {
    const t = 0.014
    const n = Math.min(count, Math.max(1, Math.floor((clear * 0.85) / t)))
    return (
      <group position={[x + 0.065, base, z]} userData={SHELF_ITEM} {...events}>
        {Array.from({ length: n }, (_, i) => (
          <mesh key={i} position={[0, t * (i + 0.5), 0]}>
            <boxGeometry args={[0.125, t - 0.002, 0.085]} />
            <meshStandardMaterial color={i % 2 ? '#eef2f5' : '#e2e8ed'} roughness={0.4} />
          </mesh>
        ))}
      </group>
    )
  }
  if (shape === 'box') {
    const bh = Math.min(0.11, clear * 0.6)
    return (
      <group position={[x, base, z]} userData={SHELF_ITEM} {...events}>
        {Array.from({ length: count }, (_, i) => (
          <mesh key={i} position={[0.04 + i * 0.09, bh / 2, 0]}>
            <boxGeometry args={[0.08, bh, 0.11]} />
            <meshStandardMaterial color={hash(item.id + i) % 3 ? '#cfa877' : '#e3ebf1'} roughness={0.85} />
          </mesh>
        ))}
      </group>
    )
  }
  if (shape === 'vial') {
    const vh = Math.min(0.09, clear * 0.6)
    return (
      <group position={[x, base, z]} userData={SHELF_ITEM} {...events}>
        {Array.from({ length: count }, (_, i) => (
          <group key={i} position={[0.012 + i * 0.03, 0, 0]}>
            <mesh position={[0, vh / 2, 0]}>
              <cylinderGeometry args={[0.011, 0.011, vh, 12]} />
              {glassMat}
            </mesh>
            <mesh position={[0, vh + 0.008, 0]}>
              <cylinderGeometry args={[0.012, 0.012, 0.016, 12]} />
              {capMat}
            </mesh>
          </group>
        ))}
      </group>
    )
  }
  // Bottle: body, shoulder, neck and cap.
  const body = bottleH * 0.62
  return (
    <group position={[x, base, z]} userData={SHELF_ITEM} {...events}>
      {Array.from({ length: count }, (_, i) => (
        <group key={i} position={[r + i * (2 * r + 0.012), 0, 0]}>
          <mesh position={[0, body / 2, 0]}>
            <cylinderGeometry args={[r, r, body, 18]} />
            {glassMat}
          </mesh>
          <mesh position={[0, body + bottleH * 0.08, 0]}>
            <cylinderGeometry args={[r * 0.45, r, bottleH * 0.16, 18]} />
            {glassMat}
          </mesh>
          <mesh position={[0, body + bottleH * 0.24, 0]}>
            <cylinderGeometry args={[r * 0.5, r * 0.5, bottleH * 0.16, 14]} />
            {capMat}
          </mesh>
        </group>
      ))}
    </group>
  )
}
