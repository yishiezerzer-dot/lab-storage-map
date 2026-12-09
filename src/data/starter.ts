// Starter layout from the lab's hand sketch (2026-12-09), at roughly 2.5 cm per pixel of the photo, plus
// the walkthrough video. Sizes and positions are approximate; everything can be adjusted in Edit mode.
//
// World frame: origin at the main entrance, x runs along the corridor towards the exit, z runs across it.
// Walking in, LEFT is small z and RIGHT is large z. Rotation 0 faces +z, 90 faces +x (towards the exit),
// 180 faces -z, 270 faces -x (back towards the entrance).
import type { Item, Room, Rotation, Section, Snapshot, Unit, UnitType } from './types'

// Spreads the layout out (rooms and spacing) without changing unit sizes. The positions below were
// sketched at 1.0; raise this if things feel cramped.
const SCALE = 1.3
const sc = (v: number) => Math.round(v * SCALE * 100) / 100

const room = (id: string, name: string, x: number, z: number, width: number, depth: number, color: string, partOf = ''): Room => ({
  id, name, x: sc(x), z: sc(z), width: sc(width), depth: sc(depth), color, partOf, version: 1,
})

const rooms: Room[] = [
  // Main lab = the corridor, plus the open area on the left and the bench area on the right (pieces,
  // positioned from the corridor's corner at x 0, z 4).
  room('main-lab', 'Main lab', 0, 4, 14, 3.8, '#eef1f4'),
  room('main-lab-left', '', 3.5, -4, 9, 4, '#eef1f4', 'main-lab'),
  room('main-lab-right', '', 7.8, 3.8, 3.7, 4.6, '#eef1f4', 'main-lab'),
  room('room-3', 'Room 3 · LCMS / instruments', 3.1, 7.8, 4.7, 5.7, '#eef0f7'),
  room('microscopy', 'Microscopy room', 11.5, 7.8, 3.1, 4.6, '#f1f0f6'),
]

const units: Unit[] = []
const sections: Section[] = []

type SectionSpec = { shelves?: number; drawers?: number; shelfLabel?: string; drawerLabel?: string; shelfLabels?: string[] }

function unit(
  id: string,
  roomId: string,
  name: string,
  type: UnitType,
  x: number,
  z: number,
  rotation: Rotation,
  size: [number, number, number],
  spec: SectionSpec = {},
) {
  const [width, depth, height] = size
  units.push({ id, roomId, name, type, x: sc(x), z: sc(z), rotation, width, depth, height, version: 1 })
  let index = 1
  for (let i = 1; i <= (spec.shelves ?? 0); i++) {
    sections.push({ id: `${id}-s${i}`, unitId: id, kind: 'shelf', index: index++, label: spec.shelfLabels?.[i - 1] ?? `${spec.shelfLabel ?? 'Shelf'} ${i}`, version: 1 })
  }
  for (let i = 1; i <= (spec.drawers ?? 0); i++) {
    sections.push({ id: `${id}-d${i}`, unitId: id, kind: 'drawer', index: index++, label: `${spec.drawerLabel ?? 'Drawer'} ${i}`, version: 1 })
  }
}

// Main-lab units are positioned from the corridor's corner (world x 0, z 4): world z = 4 + z.
const hood: SectionSpec = { shelves: 1, shelfLabel: 'Work surface', drawers: 2, drawerLabel: 'Solvent drawer' }

// ---- Glovebox alcove (photo, 2026-12-09): first opening on the left, world x 3.5-6.6, z 0-3.6 ----
// Left wall (entrance side): glovebox on its table, mobile drawer unit in front of it.
unit('glovebox', 'main-lab', 'Glovebox', 'glovebox', 3.9, -2.0, 90, [2.0, 0.8, 1.9], { shelves: 1, shelfLabel: 'Chamber' })
unit('glovebox-drawers', 'main-lab', 'Drawer unit (by the glovebox)', 'drawer_unit', 3.8, -0.65, 90, [0.5, 0.55, 0.75], { drawers: 3 })
// Back wall (the lab's left wall): low cupboard with the 2 desiccators on top, stacked ovens, drawers under the bench.
unit('amino-acids', 'main-lab', 'Amino & hydroxy acids cupboard + desiccators', 'cabinet', 4.2, -3.7, 0, [1.2, 0.6, 1.5], {
  shelves: 4,
  shelfLabels: ['Desiccator 1 (on top)', 'Desiccator 2 (on top)', 'Cupboard shelf 1', 'Cupboard shelf 2'],
})
unit('ovens', 'main-lab', 'Ovens (2, stacked)', 'cabinet', 5.2, -3.67, 0, [0.7, 0.65, 1.65], { shelves: 2, shelfLabels: ['Upper oven', 'Lower oven'] })
unit('bench-printer', 'main-lab', 'Bench (3D printer, rotavap)', 'bench', 5.72, -3.6, 0, [1.75, 0.8, 0.9])
unit('bench-printer-drawers', 'main-lab', 'Drawer unit (under the bench)', 'drawer_unit', 5.85, -3.7, 0, [0.5, 0.55, 0.75], { drawers: 4 })
unit('corner-shelves', 'main-lab', 'Open shelves (corner, above bench)', 'wall_cabinet', 6.3, -3.82, 0, [0.6, 0.35, 2.2], { shelves: 3 })
// Right wall: one fume hood facing the glovebox, drawers underneath.
unit('fume-hood-1', 'main-lab', 'Fume hood 1 (glovebox alcove)', 'fume_hood', 6.15, -2.15, 270, [1.5, 0.9, 2.3], {
  shelves: 1,
  shelfLabel: 'Work surface',
  drawers: 4,
  drawerLabel: 'Solvent drawer',
})

// ---- Further along the left side (not yet checked against photos) ----
unit('fume-hood-2', 'main-lab', 'Fume hood 2', 'fume_hood', 7.6, -1.35, 90, [1.5, 0.9, 2.3], hood)
unit('fume-hood-3', 'main-lab', 'Fume hood 3', 'fume_hood', 9.9, -3.1, 270, [1.5, 0.9, 2.3], hood)
unit('fume-hood-4', 'main-lab', 'Fume hood 4', 'fume_hood', 9.9, -1.4, 270, [1.5, 0.9, 2.3], hood)

// ---- Benches at the far end of the left area ----
unit('bench-left-1', 'main-lab', 'Bench', 'bench', 12.1, -1.95, 270, [3.8, 0.75, 0.9])
unit('bench-left-2', 'main-lab', 'Bench', 'bench', 10.9, -1.95, 90, [3.8, 0.6, 0.9])

// ---- Right side, after Room 3: salts cabinet, two benches, then cold storage outside the microscopy room ----
unit('salts-buffers', 'main-lab', 'Salts & buffers cabinet', 'cabinet', 8.1, 4.8, 90, [1.0, 0.5, 2.0], { shelves: 5 })
unit('bench-right-1', 'main-lab', 'Bench', 'bench', 8.95, 6.2, 270, [4.2, 0.7, 0.9])
unit('bench-right-2', 'main-lab', 'Bench', 'bench', 9.7, 6.2, 90, [4.2, 0.7, 0.9])
unit('glass-fridge', 'main-lab', 'Glass-door fridge (4 °C)', 'fridge', 11.05, 4.6, 270, [1.4, 0.8, 2.0], { shelves: 4, drawers: 4 })
unit('angelantoni', 'main-lab', 'Angelantoni upright', 'freezer', 11.1, 5.9, 270, [0.8, 0.8, 2.0], { shelves: 5 })
unit('cryocube', 'main-lab', 'Eppendorf CryoCube (−80 °C)', 'freezer', 11.05, 7.3, 270, [0.8, 0.9, 2.0], { shelves: 5 })

// ---- Room 3 (LCMS / instruments), corner at world x 3.1, z 7.8; the corridor is its left wall ----
unit('freezer-20', 'room-3', 'Freezer (−20 °C)', 'freezer', 1.9, 0.4, 0, [0.7, 0.7, 1.8], { drawers: 4 })
unit('lcms-instrument', 'room-3', 'LCMS instrument', 'bench', 1.9, 1.9, 90, [2.0, 0.8, 1.2])
unit('lcms-cabinet-1', 'room-3', 'LCMS high cabinet 1', 'cabinet', 4.4, 3.1, 270, [1.0, 0.5, 2.2], { shelves: 5 })
unit('lcms-cabinet-2', 'room-3', 'LCMS high cabinet 2', 'cabinet', 4.4, 4.2, 270, [1.0, 0.5, 2.2], { shelves: 5 })
unit('lcms-drawers', 'room-3', 'LC-MS drawers', 'drawer_unit', 1.5, 5.35, 180, [2.6, 0.6, 0.9], { drawers: 6 })

// ---- Microscopy room (end of the corridor, right), corner at world x 11.5, z 7.8 ----
unit('micro-cabinet-1', 'microscopy', 'Microscopy cabinet 1', 'cabinet', 2.8, 0.65, 270, [1.0, 0.5, 2.0], { shelves: 5 })
unit('micro-cabinet-2', 'microscopy', 'Microscopy cabinet 2', 'cabinet', 2.8, 1.75, 270, [1.0, 0.5, 2.0], { shelves: 5 })
unit('micro-cabinet-3', 'microscopy', 'Microscopy cabinet 3', 'cabinet', 2.8, 2.85, 270, [1.0, 0.5, 2.0], { shelves: 5 })
unit('micro-cabinet-4', 'microscopy', 'Microscopy cabinet 4', 'cabinet', 2.8, 3.95, 270, [1.0, 0.5, 2.0], { shelves: 5 })
unit('microscope-bench', 'microscopy', 'Microscope bench', 'bench', 1.2, 0.4, 0, [1.8, 0.8, 0.9])

// ---- Example items (isExample: true) so search works from day one. Delete them once real data is in. ----
const items: Item[] = []
function item(sectionId: string, name: string, quantity: number, unitLabel: string, category: string, notes = '') {
  items.push({
    id: `ex-${items.length + 1}`,
    sectionId,
    name,
    quantity,
    unit: unitLabel,
    category,
    notes,
    isExample: true,
    updatedBy: 'starter',
    updatedAt: '',
    version: 1,
  })
}

item('amino-acids-s3', 'Glycine', 2, 'bottles', 'Amino acid')
item('amino-acids-s3', 'L-Serine', 1, 'bottles', 'Amino acid')
item('amino-acids-s4', 'Glycolic acid', 1, 'bottles', 'Hydroxy acid')
item('amino-acids-s4', 'Lactic acid', 1, 'bottles', 'Hydroxy acid')
item('salts-buffers-s2', 'Sodium chloride', 3, 'bottles', 'Salt')
item('salts-buffers-s3', 'Tris base', 1, 'bottles', 'Buffer')
item('salts-buffers-s3', 'PBS tablets', 2, 'packs', 'Buffer')
item('fume-hood-1-d1', 'Methanol', 4, 'bottles', 'Solvent')
item('fume-hood-1-d2', 'Dichloromethane', 2, 'bottles', 'Solvent')
item('lcms-cabinet-1-s2', 'LC-MS vials 2 mL', 5, 'boxes', 'LCMS consumable')
item('lcms-cabinet-1-s3', 'C18 column', 2, 'pcs', 'LCMS consumable')
item('lcms-cabinet-2-s1', 'Acetonitrile (LC-MS grade)', 6, 'bottles', 'Solvent')
item('freezer-20-d1', 'Calibration standards', 1, 'boxes', 'Standard')
item('glass-fridge-s2', 'Buffer stocks (4 °C)', 4, 'bottles', 'Buffer')
item('cryocube-s1', 'Sample rack A', 1, 'racks', 'Samples')
item('micro-cabinet-1-s1', 'Pipette tips 10 µL', 8, 'boxes', 'Tips')
item('micro-cabinet-1-s2', 'Pipette tips 200 µL', 10, 'boxes', 'Tips')
item('micro-cabinet-1-s3', 'Pipette tips 1000 µL', 6, 'boxes', 'Tips')
item('micro-cabinet-2-s1', '96-well plates, flat bottom', 20, 'plates', 'Plates')

export const starterSnapshot = (): Snapshot => structuredClone({ rooms, units, sections, items })
