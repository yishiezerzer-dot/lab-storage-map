// Reading a LabSuit inventory export ("Chemical" sheet): its columns are turned into the app's own import
// columns, and its LOCATION / SUB_LOCATION into a shelf on the map. Then the usual import (planImport) runs.
import type { Snapshot } from '@/data/types'
import type { Cell } from './importItems'
import { placesOf } from './items'

/** A LabSuit export: it has SERIAL_NUMBER and LOCATION columns. */
export function isLabsuit(rows: Cell[][]): boolean {
  const header = (rows[0] ?? []).map((c) => String(c ?? '').trim().toUpperCase())
  return header.includes('SERIAL_NUMBER') && header.includes('LOCATION')
}

/** Where a shelf is: a unit and the label of one of its shelves or drawers. */
type Spot = { unit: string; label: string }

const UNSORTED = 'Unsorted (shelf not recorded)'
const HOOD_DRAWERS: Spot[] = [1, 2, 3].flatMap((h) => [1, 2].map((d) => ({ unit: `fume-hood-${h}`, label: `Solvent drawer ${d}` })))

/**
 * LabSuit's LOCATION|SUB_LOCATION (lower case) to the shelves on this lab's map. Several shelves = the rows
 * are shared out between them in order (the fume hoods' solvent drawers).
 */
const PLACES: Record<string, Spot[]> = {
  'cupboard|1': [{ unit: 'amino-acids', label: 'Cupboard shelf 1' }],
  'cupboard|2': [{ unit: 'amino-acids', label: 'Cupboard shelf 2' }],
  'cupboard|3': [{ unit: 'amino-acids', label: 'Cupboard shelf 3' }],
  'cupboard|': [{ unit: 'amino-acids', label: UNSORTED }],
  'desiccator|': [{ unit: 'amino-acids', label: 'Desiccator 1 (on top)' }],
  'small desiccator|': [{ unit: 'amino-acids', label: 'Desiccator 2 (on top)' }],
  'cabinet|': [{ unit: 'salts-buffers', label: UNSORTED }],
  'chemical hood drawer|drawer 1': [HOOD_DRAWERS[0]],
  'chemical hood drawer|': HOOD_DRAWERS,
  'freezer (-20)|': [{ unit: 'freezer-20', label: UNSORTED }],
  'small freezer (-20)|': [{ unit: 'small-freezer-20', label: UNSORTED }],
  'refrigerator +4c|': [{ unit: 'glass-fridge', label: UNSORTED }],
  'glovebox|': [{ unit: 'glovebox', label: 'Chamber 1' }],
}

const OUT_HEADER = ['code', 'name', 'kind', 'quantity', 'unit', 'container size', 'cas', 'catalog no', 'lot', 'purity', 'supplier', 'received', 'expires', 'notes', 'links', 'location']

const url = (s: string) => (!s ? '' : /^https?:\/\//i.test(s) ? s : `https://${s}`)
/** Mis-encoded Greek letters in supplier names ("^b-D-…" for β-D-…). */
const fixName = (s: string) => s.replace(/\^a(?=-)/g, 'α').replace(/\^b(?=-)/g, 'β').replace(/\^g(?=-)/g, 'γ')

/**
 * The export's rows in the app's import shape. Not imported on purpose: PRICE and OWNER (the inventory can be
 * read by anyone with the link), and columns LabSuit leaves empty. `warnings` names locations it couldn't place.
 */
export function labsuitRows(rows: Cell[][], db: Snapshot): { rows: Cell[][]; unknownPlaces: string[] } {
  const header = (rows[0] ?? []).map((c) => String(c ?? '').trim().toUpperCase())
  const at = (r: Cell[], col: string) => {
    const i = header.indexOf(col)
    return i === -1 ? '' : String(r[i] ?? '').trim()
  }
  // Dates may come as real Excel dates or as dd-mm-yyyy text; the import reads both.
  const date = (r: Cell[], col: string): Cell => {
    const v = r[header.indexOf(col)]
    return v instanceof Date ? v : at(r, col)
  }

  const places = placesOf(db)
  const pathOf = new Map<string, string>()
  for (const p of places.values()) pathOf.set(`${p.unit.id}|${p.section.label}`, p.path)
  const keyOf = (r: Cell[]) => `${at(r, 'LOCATION').toLowerCase()}|${at(r, 'SUB_LOCATION').toLowerCase()}`

  const body = rows.slice(1).filter((r) => at(r, 'NAME'))
  // Rows sharing several shelves are split into even runs, in the export's order.
  const total = new Map<string, number>()
  for (const r of body) total.set(keyOf(r), (total.get(keyOf(r)) ?? 0) + 1)
  const seen = new Map<string, number>()
  const unknown = new Set<string>()

  const out: Cell[][] = [OUT_HEADER]
  for (const r of body) {
    const key = keyOf(r)
    const spots = PLACES[key]
    let location = ''
    if (spots) {
      const n = seen.get(key) ?? 0
      seen.set(key, n + 1)
      const spot = spots[Math.min(spots.length - 1, Math.floor((n * spots.length) / (total.get(key) ?? 1)))]
      location = pathOf.get(`${spot.unit}|${spot.label}`) ?? ''
      if (!location) unknown.add(`${spot.unit} › ${spot.label} (not on the map)`)
    } else unknown.add([at(r, 'LOCATION'), at(r, 'SUB_LOCATION')].filter(Boolean).join(' › '))

    const inStock = at(r, 'In stock? (y/n)'.toUpperCase()).toUpperCase() !== 'N'
    const amount = at(r, 'AMOUNT_IN_STOCK')
    const supplier = at(r, 'SUPPLIER')
    const maker = at(r, 'MANUFACTURER')
    const notes = [
      at(r, 'COMMENTS'),
      [at(r, 'FORMULA'), at(r, 'MW') && `MW ${at(r, 'MW')}`].filter(Boolean).join(' · '),
      supplier && maker && maker.toLowerCase() !== supplier.toLowerCase() ? `Made by ${maker}` : '',
    ].filter(Boolean)
    const links = [
      at(r, 'URL1') && `Product page: ${url(at(r, 'URL1'))}`,
      at(r, 'URL2') && `Safety data sheet: ${url(at(r, 'URL2'))}`,
    ].filter(Boolean)

    out.push([
      at(r, 'SERIAL_NUMBER'),
      fixName(at(r, 'NAME')),
      'reagent',
      inStock ? (amount === '' ? 1 : Number(amount)) : 0,
      'bottles',
      at(r, 'PACK_SIZE'),
      at(r, 'CAS_NUMBER'),
      at(r, 'CATALOG_NUMBER'),
      at(r, 'LOT_NUMBER'),
      at(r, 'PURITY'),
      supplier || maker,
      date(r, 'SUPPLY_DATE'),
      date(r, 'EXPIRATION_DATE'),
      notes.join('\n'),
      links.join('\n'),
      location,
    ])
  }
  return { rows: out, unknownPlaces: [...unknown] }
}
