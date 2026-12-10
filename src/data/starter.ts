// Starter layout measured from the LiDAR scan of the lab (2026-12-09). Rooms, walls and units were read
// off top-down and wall-by-wall views of the scan, so positions and sizes are real metres (to ~10 cm).
// The floor plan is drawn SCALE times larger than measured (heights stay real) so the aisles are
// roomier to move through in 3D. Everything can still be adjusted in Edit mode.
//
// The measurements below are written in the SCAN's own frame, so they can be checked against it:
//   sx runs along the corridor: main entrance at sx 7.9, yellow exit door at sx -5.6;
//   sz runs across it: the glovebox room and the bench room with 2 hoods are at +sz, Room 3 at -sz.
// The app's world frame is that turned 180°: origin at the main entrance, x runs down the corridor and,
// walking in, LEFT is small z and RIGHT is large z. Rotation 0 faces +z, 90 faces +x, 180 -z, 270 -x.
import { makeItem, type Item, type Room, type Rotation, type Section, type Snapshot, type Unit, type UnitType } from './types'

type Span = [number, number]
/** Which way the unit's front faces, in the scan frame. */
type Face = '+x' | '-x' | '+z' | '-z'

const SCALE = 1.3
const r2 = (v: number) => Math.round(v * 100) / 100
const AX = (sx: number) => r2((7.9 - sx) * SCALE)
const AZ = (sz: number) => r2((0.9 - sz) * SCALE)
/** A measured length on the floor plan, scaled. */
const L = (a: number, b: number) => r2((b - a) * SCALE)
const ROT: Record<Face, Rotation> = { '+x': 270, '-x': 90, '+z': 180, '-z': 0 }

const rooms: Room[] = []
const units: Unit[] = []
const sections: Section[] = []
const corner = new Map<string, [number, number]>()

/** A room (or, with partOf, an extra piece of one) from its extent in the scan. */
function room(id: string, name: string, [x0, x1]: Span, [z0, z1]: Span, color: string, partOf = '') {
  const x = AX(x1)
  const z = AZ(z1)
  const [px, pz] = partOf ? corner.get(partOf)! : [0, 0]
  if (!partOf) corner.set(id, [x, z])
  rooms.push({ id, name, x: r2(x - px), z: r2(z - pz), width: L(x0, x1), depth: L(z0, z1), color, partOf, version: 1 })
}

type SectionSpec = { shelves?: number; drawers?: number; shelfLabel?: string; drawerLabel?: string; shelfLabels?: string[] }

/** A unit from its footprint in the scan, the way its front faces, and its height. */
function unit(
  id: string,
  roomId: string,
  name: string,
  type: UnitType,
  [x0, x1]: Span,
  [z0, z1]: Span,
  face: Face,
  height: number,
  spec: SectionSpec = {},
) {
  const [rx, rz] = corner.get(roomId)!
  const alongZ = face === '+x' || face === '-x'
  units.push({
    id,
    roomId,
    name,
    type,
    x: r2(AX((x0 + x1) / 2) - rx),
    z: r2(AZ((z0 + z1) / 2) - rz),
    rotation: ROT[face],
    width: alongZ ? L(z0, z1) : L(x0, x1),
    depth: alongZ ? L(x0, x1) : L(z0, z1),
    height,
    version: 1,
  })
  let index = 1
  for (let i = 1; i <= (spec.shelves ?? 0); i++) {
    sections.push({ id: `${id}-s${i}`, unitId: id, kind: 'shelf', index: index++, label: spec.shelfLabels?.[i - 1] ?? `${spec.shelfLabel ?? 'Shelf'} ${i}`, version: 1 })
  }
  for (let i = 1; i <= (spec.drawers ?? 0); i++) {
    sections.push({ id: `${id}-d${i}`, unitId: id, kind: 'drawer', index: index++, label: `${spec.drawerLabel ?? 'Drawer'} ${i}`, version: 1 })
  }
}

// ---- Rooms ----
// Main lab: the corridor plus the open areas off it (pieces). The pieces tile the floor without overlapping.
room('main-lab', 'Main lab', [-5.6, 7.9], [-0.95, 0.9], '#eef1f4')
room('main-lab-left', '', [-5.6, 4.6], [0.9, 4.65], '#eef1f4', 'main-lab') // glovebox room + bench room with 2 hoods
room('main-lab-right', '', [-4.25, 2.05], [-4.95, -0.95], '#eef1f4', 'main-lab') // bench area with the cold storage
room('main-lab-r3-strip', '', [2.05, 5.95], [-1.2, -0.95], '#eef1f4', 'main-lab') // corridor in front of Room 3
room('main-lab-entrance-r', '', [5.95, 7.9], [-1.4, -0.95], '#eef1f4', 'main-lab')
room('main-lab-entrance-l', '', [4.6, 7.9], [0.9, 1.6], '#eef1f4', 'main-lab')
room('room-3', 'Room 3 · LCMS / instruments', [2.05, 5.95], [-4.9, -1.2], '#eef0f7')
room('microscopy', 'Microscopy room', [-7.65, -4.25], [-4.95, -0.95], '#f1f0f6')

const hood: SectionSpec = { shelves: 1, shelfLabel: 'Work surface', drawers: 2, drawerLabel: 'Solvent cabinet' }
const BENCH = 0.95

// ---- Entrance (both sides of the corridor) ----
unit('entrance-cabinet-r1', 'main-lab', 'Tall grey cabinet (entrance, right 1)', 'cabinet', [6.3, 7.6], [-1.35, -0.75], '+z', 2.3, { shelves: 5 })
unit('entrance-cabinet-r2', 'main-lab', 'Tall grey cabinet (entrance, right 2)', 'cabinet', [5.0, 6.3], [-1.35, -0.75], '+z', 2.3, { shelves: 5 })
unit('entrance-cabinet-l', 'main-lab', 'Tall grey cabinet (entrance, left)', 'cabinet', [5.1, 6.95], [1.05, 1.6], '-z', 2.2, { shelves: 5 })

// ---- Glovebox room (first opening on the left) ----
unit('gas-cylinders', 'main-lab', 'Gas cylinders (argon)', 'other', [4.3, 4.6], [0.95, 1.45], '-x', 1.6)
unit('glovebox-drawers', 'main-lab', 'Drawer unit (by the glovebox)', 'drawer_unit', [3.9, 4.45], [1.0, 1.5], '-x', 0.85, { drawers: 3 })
unit('glovebox', 'main-lab', 'Glovebox', 'glovebox', [3.8, 4.6], [1.9, 3.9], '-x', 1.9, { shelves: 1, shelfLabel: 'Chamber' })
// Back wall: cupboard with the 2 desiccators on top, stacked ovens, bench with a drawer unit.
unit('amino-acids', 'main-lab', 'Amino & hydroxy acids cupboard + desiccators', 'cabinet', [2.85, 3.75], [4.0, 4.6], '-z', 1.8, {
  shelves: 4,
  shelfLabels: ['Desiccator 1 (on top)', 'Desiccator 2 (on top)', 'Cupboard shelf 1', 'Cupboard shelf 2'],
})
unit('ovens', 'main-lab', 'Ovens (2, stacked)', 'cabinet', [1.85, 2.75], [3.95, 4.6], '-z', 1.75, { shelves: 2, shelfLabels: ['Upper oven', 'Lower oven'] })
unit('bench-glovebox-back', 'main-lab', 'Bench (back wall)', 'bench', [1.0, 1.85], [3.95, 4.6], '-z', BENCH)
unit('bench-printer-drawers', 'main-lab', 'Drawer unit (under the back bench)', 'drawer_unit', [1.3, 1.85], [4.05, 4.6], '-z', 0.85, { drawers: 4 })
// Wall shared with the bench room: one fume hood facing the glovebox, then the 3D-printer bench under open shelves.
unit('fume-hood-1', 'main-lab', 'Fume hood 1 (glovebox room)', 'fume_hood', [0.45, 1.4], [1.55, 3.0], '+x', 2.35, hood)
unit('bench-printer', 'main-lab', 'Bench (3D printer, chiller)', 'bench', [0.45, 1.35], [3.0, 4.6], '+x', BENCH)
unit('printer-3d', 'main-lab', '3D printer', 'instrument', [0.6, 1.25], [3.4, 3.95], '+x', 0.6)
unit('corner-shelves', 'main-lab', 'Open shelves (above the 3D printer bench)', 'wall_cabinet', [0.45, 0.8], [3.0, 4.6], '+x', 0.75, { shelves: 2 })
unit('wall-hoods', 'main-lab', 'Wall (between the glovebox room and the bench room)', 'wall', [0.25, 0.45], [1.4, 4.65], '+x', 0.45)
unit('wall-glovebox-front', 'main-lab', 'Wall (behind the corridor bench)', 'wall', [0.25, 1.4], [1.4, 1.5], '-z', 0.45)

// ---- Corridor, left side: bench facing the corridor in front of that wall ----
unit('bench-corridor', 'main-lab', 'Bench (corridor, centrifuges)', 'bench', [-0.7, 0.95], [0.85, 1.4], '-z', BENCH)
unit('floor-centrifuge', 'main-lab', 'Centrifuge (large, on stand)', 'other', [0.95, 1.45], [0.85, 1.4], '-z', 1.35)
unit('corridor-drawers-1', 'main-lab', 'Drawer unit (corridor bench 1)', 'drawer_unit', [0.05, 0.55], [0.9, 1.4], '-z', 0.85, { drawers: 4 })
unit('corridor-drawers-2', 'main-lab', 'Drawer unit (corridor bench 2)', 'drawer_unit', [-0.45, 0.05], [0.9, 1.4], '-z', 0.85, { drawers: 4 })
unit('benchtop-centrifuge', 'main-lab', 'Benchtop centrifuge', 'instrument', [0.2, 0.6], [0.9, 1.35], '-z', 0.3)

// ---- Bench room (left, past the wall): 2 fume hoods, island bench, sink bench on the far wall ----
unit('fume-hood-2', 'main-lab', 'Fume hood 2', 'fume_hood', [-0.65, 0.25], [1.6, 2.95], '-x', 2.35, hood)
unit('fume-hood-3', 'main-lab', 'Fume hood 3', 'fume_hood', [-0.65, 0.25], [3.0, 4.25], '-x', 2.35, hood)
unit('bench-island', 'main-lab', 'Island bench (two-sided)', 'bench', [-3.75, -2.5], [0.85, 4.6], '-x', BENCH)
unit('reagent-shelves', 'main-lab', 'Reagent shelves (on the island bench)', 'wall_cabinet', [-3.25, -2.95], [0.95, 4.5], '-x', 0.6, { shelves: 2 })
unit('bench-sink-left', 'main-lab', 'Bench (sink, rotavap) on the far wall', 'bench', [-5.6, -4.9], [0.95, 4.45], '+x', BENCH)
unit('sink-left-drawers-1', 'main-lab', 'Drawer unit (by the sink)', 'drawer_unit', [-5.55, -4.95], [0.98, 1.5], '+x', 0.85, { drawers: 4 })
unit('sink-left-cupboard', 'main-lab', 'Cupboard (under the sink)', 'cabinet', [-5.55, -4.95], [1.55, 2.45], '+x', 0.85, { shelves: 1 })
unit('sink-left-drawers-2', 'main-lab', 'Drawer unit (far wall 2)', 'drawer_unit', [-5.55, -4.95], [2.45, 2.95], '+x', 0.85, { drawers: 4 })
unit('sink-left-drawers-3', 'main-lab', 'Drawer unit (far wall 3)', 'drawer_unit', [-5.55, -4.95], [2.95, 3.45], '+x', 0.85, { drawers: 4 })
unit('sink-left-drawers-4', 'main-lab', 'Drawer unit (far wall 4)', 'drawer_unit', [-5.55, -4.95], [3.45, 3.95], '+x', 0.85, { drawers: 4 })
unit('wall-shelf-left', 'main-lab', 'Wall shelf (above the far bench)', 'wall_cabinet', [-5.6, -5.3], [2.5, 4.4], '+x', 0.4, { shelves: 1 })

// ---- Corridor, right side ----
unit('salts-buffers', 'main-lab', 'Salts & buffers cabinet', 'cabinet', [2.0, 2.95], [-1.2, -0.65], '+z', 2.3, { shelves: 5 })
unit('corridor-centrifuge', 'main-lab', 'Centrifuge (on stand)', 'other', [1.2, 1.95], [-1.55, -0.95], '+z', 1.35)
unit('corridor-wall-cabinet', 'main-lab', 'Glove shelf (above the centrifuge)', 'wall_cabinet', [1.2, 1.95], [-1.45, -1.1], '+z', 0.4, { shelves: 1 })
unit('sink-counter', 'main-lab', 'Sink counter (corridor)', 'bench', [-1.55, 0.4], [-1.45, -0.95], '+z', BENCH)
unit('sink-cupboard', 'main-lab', 'Cupboard (under the corridor sink)', 'cabinet', [-1.5, -0.5], [-1.4, -0.95], '+z', 0.85, { shelves: 1 })
unit('wall-sink', 'main-lab', 'Wall (behind the corridor sink)', 'wall', [-1.6, 0.6], [-1.55, -1.45], '+z', 0.45)
unit('exit-cabinet', 'main-lab', 'Tall grey cabinet (by the exit)', 'cabinet', [-4.25, -3.2], [-1.55, -0.95], '+z', 2.3, { shelves: 5 })

// ---- Bench area on the right (between the corridor sink and Room 3), with the cold storage ----
unit('glass-fridge', 'main-lab', 'Glass-door fridge (4 °C)', 'fridge', [-3.9, -3.05], [-2.95, -1.6], '+x', 2.0, { shelves: 5 })
unit('cryocube', 'main-lab', 'Eppendorf CryoCube (−80 °C)', 'freezer', [-3.9, -3.0], [-4.6, -3.35], '+x', 2.0, { shelves: 5 })
unit('bench-right-island', 'main-lab', 'Island bench', 'bench', [-1.6, -0.45], [-4.95, -2.0], '+x', BENCH)
unit('island-shelves', 'main-lab', 'Shelves (on the island bench)', 'wall_cabinet', [-1.25, -0.85], [-4.9, -2.1], '+x', 0.6, { shelves: 2 })
unit('bench-right-wall', 'main-lab', 'Bench (computer, instruments) along Room 3 wall', 'bench', [1.05, 1.8], [-4.9, -1.05], '-x', BENCH)
unit('right-shelves-1', 'main-lab', 'Open shelves 1 (above the bench)', 'wall_cabinet', [1.45, 1.8], [-4.85, -2.95], '-x', 0.75, { shelves: 2 })
unit('right-shelves-2', 'main-lab', 'Open shelves 2 (above the bench)', 'wall_cabinet', [1.45, 1.8], [-2.95, -1.05], '-x', 0.75, { shelves: 2 })
unit('right-bench-drawers', 'main-lab', 'Drawer unit (under the computer bench)', 'drawer_unit', [1.2, 1.75], [-4.1, -3.75], '-x', 0.85, { drawers: 4 })
unit('right-incubator', 'main-lab', 'Incubator (under the bench)', 'cabinet', [1.1, 1.75], [-3.3, -2.55], '-x', 0.85, { shelves: 2 })

// ---- Room 3 (LCMS / instruments). Door in the corridor wall at sx 4.0-4.85 ----
// Door wall (inside): ice maker and autoclave left of the door; the -20 freezer in the corner beside them.
unit('freezer-20', 'room-3', 'Freezer (−20 °C)', 'freezer', [2.05, 2.8], [-2.25, -1.3], '+x', 2.05, { drawers: 4 })
unit('ice-maker', 'room-3', 'Ice maker', 'other', [2.95, 3.3], [-1.85, -1.2], '-z', 0.75)
unit('autoclave', 'room-3', 'Autoclave', 'other', [3.4, 4.0], [-1.85, -1.2], '-z', 0.9)
// Left wall: freeze dryer on its drawer unit, bench, wall cabinets above.
unit('bench-r3-left', 'room-3', 'Bench (freeze dryer)', 'bench', [2.05, 2.75], [-4.15, -2.9], '+x', BENCH)
unit('freeze-dryer-drawers', 'room-3', 'Drawer unit (under the freeze dryer)', 'drawer_unit', [2.1, 2.7], [-3.4, -2.95], '+x', 0.95, { drawers: 4 })
unit('freeze-dryer', 'room-3', 'Freeze dryer', 'instrument', [2.1, 2.7], [-3.4, -2.95], '+x', 0.85)
unit('r3-wall-cabinet-l1', 'room-3', 'Wall cabinet (left wall)', 'wall_cabinet', [2.05, 2.4], [-4.25, -2.95], '+x', 0.65, { shelves: 2 })
// Back wall: one long bench. Plate reader, spectrophotometer, computers (drawers below), LC-MS in the corner.
unit('bench-r3-back', 'room-3', 'Bench (computers, LC-MS)', 'bench', [2.05, 5.6], [-4.9, -4.15], '+z', BENCH)
unit('plate-reader', 'room-3', 'Plate reader (BioTek)', 'instrument', [2.45, 2.85], [-4.85, -4.35], '+z', 0.35)
unit('spectrophotometer', 'room-3', 'Spectrophotometer', 'instrument', [2.9, 3.25], [-4.85, -4.45], '+z', 0.25)
unit('r3-computers', 'room-3', 'Computers (2 monitors)', 'instrument', [3.3, 4.5], [-4.9, -4.6], '+z', 0.45)
unit('r3-computer-drawers', 'room-3', 'Drawer unit (under the computers)', 'drawer_unit', [3.4, 3.85], [-4.85, -4.25], '+z', 0.85, { drawers: 4 })
unit('lcms-instrument', 'room-3', 'LC-MS (LC stack + MS)', 'instrument', [4.85, 5.9], [-4.85, -3.85], '+z', 0.95)
unit('r3-wall-cabinet-back', 'room-3', 'Wall cabinet (back wall)', 'wall_cabinet', [2.4, 3.45], [-4.9, -4.55], '+z', 0.65, { shelves: 2 })
// Right wall: bench in the far corner, the LCMS high cabinets along the whole wall.
unit('bench-r3-right', 'room-3', 'Bench (right wall)', 'bench', [5.25, 5.95], [-3.85, -2.95], '-x', BENCH)
unit('lcms-cabinet-1', 'room-3', 'LCMS high cabinet 1', 'wall_cabinet', [5.6, 5.95], [-4.6, -3.5], '-x', 0.65, { shelves: 3 })
unit('lcms-cabinet-2', 'room-3', 'LCMS high cabinet 2', 'wall_cabinet', [5.6, 5.95], [-3.5, -2.4], '-x', 0.65, { shelves: 3 })
unit('lcms-cabinet-3', 'room-3', 'LCMS high cabinet 3', 'wall_cabinet', [5.6, 5.95], [-2.4, -1.35], '-x', 0.65, { shelves: 3 })

// ---- Microscopy room (through the yellow-framed door at the end of the corridor, right) ----
unit('micro-bench-left', 'microscopy', 'Bench (incubators below)', 'bench', [-7.65, -7.0], [-3.6, -1.4], '+x', BENCH)
unit('micro-incubator-1', 'microscopy', 'Incubator 1 (under the bench)', 'cabinet', [-7.6, -7.0], [-2.2, -1.4], '+x', 0.9, { shelves: 2 })
unit('micro-incubator-2', 'microscopy', 'Incubator 2 (under the bench)', 'cabinet', [-7.6, -7.0], [-3.1, -2.35], '+x', 0.9, { shelves: 2 })
unit('micro-drawers', 'microscopy', 'Drawer unit (under the bench)', 'drawer_unit', [-7.6, -7.0], [-3.55, -3.15], '+x', 0.85, { drawers: 4 })
unit('micro-cabinet-1', 'microscopy', 'Wall cabinet 1', 'wall_cabinet', [-7.65, -7.3], [-4.1, -3.2], '+x', 0.65, { shelves: 3 })
unit('micro-cabinet-2', 'microscopy', 'Wall cabinet 2', 'wall_cabinet', [-7.65, -7.3], [-3.2, -2.3], '+x', 0.65, { shelves: 3 })
unit('biosafety-cabinet', 'microscopy', 'Biosafety cabinet', 'other', [-6.75, -5.55], [-4.95, -4.15], '+z', 2.0)
unit('micro-bench-window', 'microscopy', 'Bench (under the window)', 'bench', [-5.55, -4.3], [-4.95, -4.15], '+z', BENCH)
unit('micro-bench-door', 'microscopy', 'Bench (door wall)', 'bench', [-7.0, -6.0], [-1.45, -0.95], '-z', BENCH)

// ---- Example items (isExample: true) so search works from day one. Delete them once real data is in. ----
const items: Item[] = []
function item(
  sectionId: string,
  name: string,
  quantity: number,
  unitLabel: string,
  category: string,
  extra: Partial<Item> = {},
) {
  items.push(
    makeItem({
      id: `ex-${items.length + 1}`,
      sectionId,
      name,
      quantity,
      unit: unitLabel,
      category,
      ...extra,
      isExample: true,
      createdBy: 'starter',
      updatedBy: 'starter',
    }),
  )
}

item('amino-acids-s3', 'Glycine', 2, 'bottles', 'Amino acid', { smiles: 'NCC(=O)O', cas: '56-40-6', minQuantity: 3, supplier: 'Sigma-Aldrich' })
item('amino-acids-s3', 'L-Serine', 1, 'bottles', 'Amino acid', { smiles: 'N[C@@H](CO)C(=O)O', cas: '56-45-1' })
item('amino-acids-s4', 'Glycolic acid', 1, 'bottles', 'Hydroxy acid', { smiles: 'OCC(=O)O', cas: '79-14-1' })
item('amino-acids-s4', 'Lactic acid', 1, 'bottles', 'Hydroxy acid', { smiles: 'CC(O)C(=O)O', cas: '50-21-5' })
item('salts-buffers-s2', 'Sodium chloride', 3, 'bottles', 'Salt', { smiles: '[Na+].[Cl-]', cas: '7647-14-5' })
item('salts-buffers-s3', 'Tris base', 1, 'bottles', 'Buffer', { smiles: 'NC(CO)(CO)CO', cas: '77-86-1' })
item('salts-buffers-s3', 'PBS tablets', 2, 'packs', 'Buffer')
item('fume-hood-1-d1', 'Methanol', 4, 'bottles', 'Solvent', { smiles: 'CO', cas: '67-56-1' })
item('fume-hood-1-d2', 'Dichloromethane', 2, 'bottles', 'Solvent', { smiles: 'ClCCl', cas: '75-09-2' })
item('lcms-cabinet-1-s2', 'LC-MS vials 2 mL', 5, 'boxes', 'LCMS consumable')
item('lcms-cabinet-1-s3', 'C18 column', 2, 'pcs', 'LCMS consumable')
item('lcms-cabinet-2-s1', 'Acetonitrile (LC-MS grade)', 6, 'bottles', 'Solvent', { smiles: 'CC#N', cas: '75-05-8' })
item('freezer-20-d1', 'Calibration standards', 1, 'boxes', 'Standard')
item('glass-fridge-s2', 'Buffer stocks (4 °C)', 4, 'bottles', 'Buffer')
item('cryocube-s1', 'Sample rack A', 1, 'racks', 'Samples')
item('micro-cabinet-1-s1', 'Pipette tips 10 µL', 8, 'boxes', 'Tips')
item('micro-cabinet-1-s2', 'Pipette tips 200 µL', 10, 'boxes', 'Tips')
item('micro-cabinet-1-s3', 'Pipette tips 1000 µL', 6, 'boxes', 'Tips', { minQuantity: 8 })
item('amino-acids-s4', 'Gly-Gly dipeptide (made in the lab)', 250, 'mg', 'Amino acid', { kind: 'product', smiles: 'NCC(=O)NCC(=O)O', project: 'Peptide formation', notes: 'Example product. Real products start as private.' })
item('micro-cabinet-2-s1', '96-well plates, flat bottom', 20, 'plates', 'Plates')

export const starterSnapshot = (): Snapshot => structuredClone({ rooms, units, sections, items, reorder: [] })
