// Starter layout estimated from the walkthrough video (2026-12-09) and the lab's own description.
// Sizes and positions are approximate; everything can be adjusted in the app's Edit mode.
//
// World frame: origin at the main entrance, x runs down the main lab towards the far (yellow) door,
// z runs across it. Walking in, the LEFT wall is at small z and the RIGHT wall at large z.
import type { Item, Room, Rotation, Section, Snapshot, Unit, UnitType } from './types'

const rooms: Room[] = [
  { id: 'main-lab', name: 'Main lab', x: 0, z: 0, width: 16, depth: 5, color: '#eef1f4', version: 1 },
  { id: 'room-3', name: 'Room 3 · LCMS / instruments', x: 0.6, z: 5, width: 4.6, depth: 4.4, color: '#eef0f7', version: 1 },
  { id: 'microscopy', name: 'Microscopy room', x: 16, z: 0, width: 4.8, depth: 5, color: '#f1f0f6', version: 1 },
]

const units: Unit[] = []
const sections: Section[] = []

type SectionSpec = { shelves?: number; drawers?: number; shelfLabel?: string; drawerLabel?: string }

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
  units.push({ id, roomId, name, type, x, z, rotation, width, depth, height, version: 1 })
  let index = 1
  for (let i = 1; i <= (spec.shelves ?? 0); i++) {
    sections.push({ id: `${id}-s${i}`, unitId: id, kind: 'shelf', index: index++, label: `${spec.shelfLabel ?? 'Shelf'} ${i}`, version: 1 })
  }
  for (let i = 1; i <= (spec.drawers ?? 0); i++) {
    sections.push({ id: `${id}-d${i}`, unitId: id, kind: 'drawer', index: index++, label: `${spec.drawerLabel ?? 'Drawer'} ${i}`, version: 1 })
  }
}

// ---- Main lab: left wall (z ≈ 0), fronts face into the room (rotation 0) ----
unit('glovebox', 'main-lab', 'Glovebox', 'glovebox', 2.4, 0.5, 0, [1.8, 0.9, 1.9], { shelves: 1, shelfLabel: 'Chamber' })
unit('amino-acids', 'main-lab', 'Amino & hydroxy acids cabinet', 'cabinet', 4.0, 0.3, 0, [1.0, 0.5, 2.0], { shelves: 5 })
unit('fume-hood-1', 'main-lab', 'Fume hood 1', 'fume_hood', 5.9, 0.45, 0, [1.5, 0.9, 2.3], { shelves: 1, shelfLabel: 'Work surface', drawers: 2, drawerLabel: 'Solvent drawer' })
unit('fume-hood-2', 'main-lab', 'Fume hood 2', 'fume_hood', 7.5, 0.45, 0, [1.5, 0.9, 2.3], { shelves: 1, shelfLabel: 'Work surface', drawers: 2, drawerLabel: 'Solvent drawer' })
unit('tall-cabinet-a', 'main-lab', 'Tall cabinet A', 'cabinet', 9.0, 0.3, 0, [1.0, 0.5, 2.0], { shelves: 5 })
unit('bench-left', 'main-lab', 'Bench', 'bench', 11.6, 0.4, 0, [3.6, 0.8, 0.9])
unit('drawers-left', 'main-lab', 'Drawer unit L1', 'drawer_unit', 10.2, 0.45, 0, [0.5, 0.6, 0.75], { drawers: 4 })

// ---- Main lab: right wall (z ≈ 5), fronts face back into the room (rotation 180) ----
unit('salts-buffers', 'main-lab', 'Salts & buffers cabinet', 'cabinet', 5.8, 4.7, 180, [1.0, 0.5, 2.0], { shelves: 5 })
unit('bench-right', 'main-lab', 'Bench', 'bench', 8.8, 4.6, 180, [3.6, 0.8, 0.9])
unit('drawers-right-1', 'main-lab', 'Drawer unit R1', 'drawer_unit', 7.4, 4.55, 180, [0.5, 0.6, 0.75], { drawers: 4 })
unit('drawers-right-2', 'main-lab', 'Drawer unit R2', 'drawer_unit', 10.2, 4.55, 180, [0.5, 0.6, 0.75], { drawers: 4 })

// ---- Cold storage: far end of the main lab, on the right ----
unit('glass-fridge', 'main-lab', 'Glass-door fridge (4 °C)', 'fridge', 12.4, 4.55, 180, [1.4, 0.8, 2.0], { shelves: 4, drawers: 4 })
unit('cryocube', 'main-lab', 'Eppendorf CryoCube (−80 °C)', 'freezer', 13.8, 4.5, 180, [0.8, 0.9, 2.0], { shelves: 5 })
unit('angelantoni', 'main-lab', 'Angelantoni upright', 'freezer', 15.0, 4.55, 180, [0.8, 0.8, 2.0], { shelves: 5 })

// ---- Room 3 (LCMS / instruments). Entered from the main lab (its local z = 0). ----
// "High cabinets for LCMS things on the right as we enter": right of someone walking in (+z) is low x.
unit('lcms-cabinet-1', 'room-3', 'LCMS cabinet 1', 'cabinet', 0.3, 1.0, 90, [1.0, 0.5, 2.2], { shelves: 5 })
unit('lcms-cabinet-2', 'room-3', 'LCMS cabinet 2', 'cabinet', 0.3, 2.1, 90, [1.0, 0.5, 2.2], { shelves: 5 })
unit('freezer-20', 'room-3', 'Freezer (−20 °C)', 'freezer', 4.2, 1.2, 270, [0.7, 0.7, 1.8], { drawers: 4 })
unit('lcms-bench', 'room-3', 'LCMS bench', 'bench', 2.4, 3.95, 180, [3.2, 0.8, 0.9])

// ---- Microscopy room (end of the corridor). Cabinets of tips and plates. ----
unit('micro-cabinet-1', 'microscopy', 'Microscopy cabinet 1', 'cabinet', 0.8, 0.3, 0, [1.0, 0.5, 2.0], { shelves: 5 })
unit('micro-cabinet-2', 'microscopy', 'Microscopy cabinet 2', 'cabinet', 1.9, 0.3, 0, [1.0, 0.5, 2.0], { shelves: 5 })
unit('micro-cabinet-3', 'microscopy', 'Microscopy cabinet 3', 'cabinet', 3.0, 0.3, 0, [1.0, 0.5, 2.0], { shelves: 5 })
unit('micro-cabinet-4', 'microscopy', 'Microscopy cabinet 4', 'cabinet', 4.1, 0.3, 0, [1.0, 0.5, 2.0], { shelves: 5 })
unit('microscope-bench', 'microscopy', 'Microscope bench', 'bench', 2.4, 4.55, 180, [3.4, 0.8, 0.9])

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

item('amino-acids-s1', 'Glycine', 2, 'bottles', 'Amino acid')
item('amino-acids-s2', 'L-Serine', 1, 'bottles', 'Amino acid')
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
