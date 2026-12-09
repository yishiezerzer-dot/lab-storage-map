import type { Room as RoomT } from '@/data/types'

const WALL_H = 0.45
const WALL_T = 0.08

export function Room({ room }: { room: RoomT }) {
  const { x, z, width: w, depth: d } = room
  const walls: [number, number, number, number][] = [
    // centre x, centre z, size x, size z
    [x + w / 2, z, w, WALL_T],
    [x + w / 2, z + d, w, WALL_T],
    [x, z + d / 2, WALL_T, d],
    [x + w, z + d / 2, WALL_T, d],
  ]
  return (
    <group>
      <mesh position={[x + w / 2, -0.01, z + d / 2]} receiveShadow>
        <boxGeometry args={[w, 0.02, d]} />
        <meshStandardMaterial color={room.color} />
      </mesh>
      {walls.map(([cx, cz, sx, sz], i) => (
        <mesh key={i} position={[cx, WALL_H / 2, cz]}>
          <boxGeometry args={[sx, WALL_H, sz]} />
          <meshStandardMaterial color="#c3cad3" />
        </mesh>
      ))}
    </group>
  )
}
