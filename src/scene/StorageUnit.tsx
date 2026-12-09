import { Edges } from '@react-three/drei'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import type { CameraControls } from '@react-three/drei'
import { useStore } from '@/data/store'
import type { Room, Section, Unit } from '@/data/types'
import { isStorage, slotLayout, snap, TYPE_COLOR, unitElevation, WALL } from './geometry'

const ACCENT = '#2563eb'
const EDGE = '#8a94a0'
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const noRaycast = () => null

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
  const open = selected && storage
  const { width: w, depth: d, height: h } = unit

  // Edit-mode dragging on the floor (room-local coordinates, snapped to 10 cm).
  const [drag, setDrag] = useState<[number, number] | null>(null)
  const dragRef = useRef<{ dx: number; dz: number; moved: boolean } | null>(null)
  const [lx, lz] = drag ?? [unit.x, unit.z]
  const hit = new THREE.Vector3()

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!editMode || !e.ray.intersectPlane(floor, hit)) return
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    dragRef.current = { dx: room.x + unit.x - hit.x, dz: room.z + unit.z - hit.z, moved: false }
    if (controls) controls.enabled = false
  }
  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const g = dragRef.current
    if (!g || !e.ray.intersectPlane(floor, hit)) return
    e.stopPropagation()
    const nx = +snap(hit.x + g.dx - room.x).toFixed(2)
    const nz = +snap(hit.z + g.dz - room.z).toFixed(2)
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
    if (!interactive || e.delta > 4) return
    e.stopPropagation()
    select(unit.id, sectionId, !editMode)
  }

  const edgeColor = selected ? ACCENT : hovered ? '#3b82f6' : EDGE
  const color = TYPE_COLOR[unit.type]
  const slots = slotLayout(unit, sections)

  return (
    <group
      position={[room.x + lx, unitElevation(unit), room.z + lz]}
      rotation-y={(unit.rotation * Math.PI) / 180}
      onPointerOver={(e) => {
        if (!interactive) return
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
          <mesh position={[0, h / 2, 0]} onClick={(e) => onClick(e)} raycast={open ? noRaycast : undefined}>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={color} transparent opacity={open ? 0 : 1} depthWrite={!open} />
            <Edges color={edgeColor} lineWidth={selected ? 2 : 1} />
          </mesh>
          {open && <OpenCarcass w={w} h={h} d={d} color={color} />}
        </>
      )}

      {storage &&
        slots.map(({ section, center, size }) => {
          const active = section.id === selectedSectionId
          const [sw, sh, sd] = size
          if (section.kind === 'drawer') {
            return (
              <mesh
                key={section.id}
                position={[0, center[1], d / 2 + 0.012]}
                onClick={(e) => onClick(e, section.id)}
              >
                <boxGeometry args={[sw - 0.02, sh - 0.025, 0.02]} />
                <meshStandardMaterial color={active ? ACCENT : '#f8f9fa'} />
                <Edges color={active ? ACCENT : '#a3acb6'} />
              </mesh>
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
                <meshStandardMaterial color={ACCENT} transparent opacity={active ? 0.28 : 0.04} depthWrite={false} />
              </mesh>
            </group>
          )
        })}

    </group>
  )
}

/** Back, sides, top and bottom: the unit with its front taken off so the shelves show. */
function OpenCarcass({ w, h, d, color }: { w: number; h: number; d: number; color: string }) {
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
        <mesh key={i} position={pos}>
          <boxGeometry args={size} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
    </>
  )
}
