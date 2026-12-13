import type { UnitType } from '@/data/types'
import type { SlotLayout } from './geometry'

// Decorative front details that make storage units read as what they are (doors, glass, handles) while
// staying schematic. None of these take clicks: they fall through to the unit or drawer underneath.
const HANDLE = '#6b7480'
const SEAM = '#a3acb6'
const GLASS = '#cfe6f6'
const BAND = '#c4ccd4'
const noRaycast = () => null

type V3 = [number, number, number]

function Bar({ at, size, color = HANDLE }: { at: V3; size: V3; color?: string }) {
  return (
    <mesh position={at} raycast={noRaycast}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} />
    </mesh>
  )
}

function Glass({ at, w, h }: { at: V3; w: number; h: number }) {
  return (
    <mesh position={at} raycast={noRaycast}>
      <boxGeometry args={[w, h, 0.006]} />
      <meshStandardMaterial color={GLASS} transparent opacity={0.75} roughness={0.15} metalness={0.1} />
    </mesh>
  )
}

/** Doors side by side over [lo, hi], with a seam between them and a handle on each. Pairs open from the middle. */
function Doors({ w, lo, hi, z, n, handleY, glass, shelfYs = [] }: {
  w: number
  lo: number
  hi: number
  z: number
  n: number
  handleY: number
  glass?: boolean
  shelfYs?: number[]
}) {
  const dw = w / n
  const h = hi - lo
  const len = Math.min(glass ? 0.3 : 0.14, h * 0.35)
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const cx = -w / 2 + dw * (i + 0.5)
        // Handle on the side that meets the neighbouring door of its pair (single door: right side).
        const side = n === 1 ? 1 : i % 2 === 0 ? 1 : -1
        return (
          <group key={i}>
            {glass && <Glass at={[cx, (lo + hi) / 2, z]} w={dw - 0.08} h={h - 0.08} />}
            {glass &&
              shelfYs.map((y) => <Bar key={y} at={[cx, y, z + 0.004]} size={[dw - 0.1, 0.008, 0.004]} color="#9cb8cc" />)}
            <Bar at={[cx + side * (dw / 2 - 0.05), handleY, z + 0.012]} size={[0.018, len, 0.018]} />
          </group>
        )
      })}
      {Array.from({ length: n - 1 }, (_, i) => (
        <Bar key={i} at={[-w / 2 + dw * (i + 1), (lo + hi) / 2, z]} size={[0.008, h, 0.004]} color={SEAM} />
      ))}
    </group>
  )
}

export function UnitFront({ type, w, h, d, slots }: { type: UnitType; w: number; h: number; d: number; slots: SlotLayout[] }) {
  const z = d / 2 + 0.004
  const drawers = slots.filter((s) => s.section.kind === 'drawer' && !s.inner)
  // One line per height: left and right columns share their shelf heights.
  const shelfYs = [...new Set(slots.filter((s) => s.section.kind === 'shelf').map((s) => +(s.center[1] - s.size[1] / 2 + 0.01).toFixed(4)))]
  const drawerTop = drawers.length ? Math.max(...drawers.map((s) => s.center[1] + s.size[1] / 2)) : 0
  const lo = drawerTop + 0.02
  const hi = h - 0.02
  if (hi - lo < 0.12 && type !== 'drawer_unit') return null

  switch (type) {
    case 'cabinet': {
      const n = Math.max(1, Math.round(w / 0.6))
      // Tall cabinets: handles at hand height. Low cupboards: near the top.
      const handleY = h > 1.3 ? Math.min(1.05, hi - 0.2) : hi - 0.12
      return <Doors w={w} lo={lo} hi={hi} z={z} n={n} handleY={handleY} />
    }
    case 'wall_cabinet': {
      const n = Math.max(1, Math.round(w / 0.6))
      return <Doors w={w} lo={lo} hi={hi} z={z} n={n} handleY={lo + 0.1} />
    }
    case 'fridge': {
      const band = Math.min(0.22, (hi - lo) * 0.12)
      return (
        <group>
          <Bar at={[0, hi - band / 2, z]} size={[w - 0.04, band, 0.006]} color={BAND} />
          <Doors w={w} lo={lo} hi={hi - band} z={z} n={w > 0.9 ? 2 : 1} handleY={Math.min(1.1, hi - band - 0.3)} glass shelfYs={shelfYs} />
        </group>
      )
    }
    case 'freezer': {
      const panelY = hi - 0.3
      return (
        <group>
          <Bar at={[0, panelY, z]} size={[w - 0.06, 0.12, 0.008]} color="#8d98a5" />
          <Bar at={[w * 0.18, panelY, z + 0.006]} size={[0.16, 0.06, 0.004]} color="#2f3a46" />
          <Doors w={w} lo={lo} hi={panelY - 0.08} z={z} n={w > 1.3 ? 2 : 1} handleY={Math.min(1.05, panelY - 0.35)} />
        </group>
      )
    }
    case 'fume_hood': {
      const top = h - 0.4
      const base = Math.max(lo, 0.85)
      return (
        <group>
          <Bar at={[0, (top + hi) / 2, z]} size={[w - 0.04, hi - top, 0.006]} color="#f2c879" />
          <Glass at={[0, (base + top) / 2, z]} w={w - 0.12} h={top - base - 0.04} />
          <Bar at={[0, base + (top - base) * 0.45, z + 0.012]} size={[w - 0.3, 0.02, 0.02]} />
        </group>
      )
    }
    case 'glovebox': {
      const base = h * 0.45
      const portY = base + (hi - base) * 0.35
      return (
        <group>
          <Glass at={[0, (base + hi - 0.06) / 2, z]} w={w - 0.1} h={hi - 0.06 - base} />
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * w * 0.2, portY, z + 0.01]} raycast={noRaycast}>
              <torusGeometry args={[0.085, 0.016, 8, 24]} />
              <meshStandardMaterial color="#3f4a56" />
            </mesh>
          ))}
        </group>
      )
    }
    default:
      return null
  }
}

/** Pull on a drawer front (drawer-local frame: centre of the front, facing +z). */
export function DrawerHandle({ w, h }: { w: number; h: number }) {
  return <Bar at={[0, h * 0.22, 0.016]} size={[Math.min(0.2, w * 0.45), 0.014, 0.014]} />
}
