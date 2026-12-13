// Import reagents and products from a spreadsheet (the app's own Excel export, or a list in a similar shape),
// and the full download (backup) of everything. Pure functions: the page reads the file and saves the result.
import { newId, type Op } from '@/data/ops'
import { isEmptySnapshot, type Item, type ItemKind, type LabSettings, type Snapshot } from '@/data/types'
import { placesOf, splitList } from './items'
import { normalize } from './search'

export type Cell = string | number | boolean | Date | null

/** Column headers the import understands (lower case), with other names people use for them. */
const FIELDS: Record<string, string[]> = {
  name: ['name', 'compound', 'reagent', 'chemical'],
  kind: ['kind', 'type'],
  code: ['code', 'label', 'lab code'],
  cas: ['cas', 'cas number', 'cas no', 'cas no.'],
  category: ['category'],
  quantity: ['amount', 'quantity', 'qty'],
  unit: ['unit', 'units'],
  minQuantity: ['minimum', 'min', 'minimum amount'],
  location: ['location', 'where', 'place'],
  supplier: ['supplier', 'vendor', 'company'],
  catalogNo: ['catalog no.', 'catalog no', 'catalog number', 'cat no', 'cat. no.'],
  lot: ['lot', 'lot no', 'batch'],
  purity: ['purity'],
  hazard: ['hazard', 'hazard class'],
  containerSize: ['container', 'container size', 'size'],
  receivedAt: ['received', 'made on', 'date received'],
  openedAt: ['opened', 'date opened'],
  expiresAt: ['expires', 'expiry', 'expiry date', 'expiration'],
  private: ['private'],
  synonyms: ['synonyms', 'other names'],
  tags: ['tags'],
  project: ['project'],
  smiles: ['smiles', 'structure'],
  notes: ['notes', 'comments', 'remarks'],
  links: ['links'],
  id: ['id'],
}

export interface ImportPlan {
  /** New items (each gets a new id). */
  creates: Partial<Item>[]
  /** Changes to items already in the app: id, version and only the fields that differ. */
  updates: (Partial<Item> & { id: string; version: number })[]
  /** Rows that were left out, with the reason (row numbers as in the spreadsheet, header = 1). */
  skipped: { row: number; reason: string }[]
  /** Rows imported with a note (e.g. a location that doesn't exist on the map). */
  warnings: { row: number; note: string }[]
  /** Columns that were not recognised. */
  ignoredColumns: string[]
}

const text = (v: Cell) => (v == null ? '' : v instanceof Date ? isoDate(v) : String(v).trim())
const isoDate = (d: Date) => d.toISOString().slice(0, 10)

/** Dates as yyyy-mm-dd: from Excel dates, ISO text or dd/mm/yyyy (the lab's way of writing them). */
function toDate(v: Cell): string | null {
  if (v == null || v === '') return ''
  if (v instanceof Date) return isoDate(v)
  const s = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return null
}

function toLinks(s: string) {
  return s
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = line.search(/https?:\/\//)
      return at > 0 ? { label: line.slice(0, at).replace(/[:\s]+$/, ''), url: line.slice(at) } : { label: '', url: line }
    })
}

/** Works out what importing these rows would do, without changing anything. `kind` is used when a row says nothing. */
export function planImport(rows: Cell[][], db: Snapshot, kind: ItemKind): ImportPlan {
  const plan: ImportPlan = { creates: [], updates: [], skipped: [], warnings: [], ignoredColumns: [] }
  const headerIndex = rows.findIndex((r) => r.some((c) => text(c)))
  if (headerIndex === -1) return plan
  const header = rows[headerIndex].map((c) => text(c).toLowerCase())
  const col: Record<string, number> = {}
  header.forEach((h, i) => {
    const field = Object.keys(FIELDS).find((f) => FIELDS[f].includes(h))
    if (field && col[field] === undefined) col[field] = i
    else if (h && !['owner', 'last changed by', 'last changed'].includes(h)) plan.ignoredColumns.push(rows[headerIndex][i] as string)
  })
  if (col.name === undefined) {
    plan.skipped.push({ row: headerIndex + 1, reason: 'No “Name” column, so nothing could be imported.' })
    return plan
  }

  const byPath = new Map([...placesOf(db)].map(([id, p]) => [normalize(p.path), id]))
  const existing = new Map(db.items.map((i) => [i.id, i]))
  const codes = new Map<string, Item[]>()
  for (const i of db.items) if (i.code) codes.set(normalize(i.code), [...(codes.get(normalize(i.code)) ?? []), i])

  rows.slice(headerIndex + 1).forEach((r, k) => {
    const row = headerIndex + k + 2
    const get = (f: string) => (col[f] === undefined ? undefined : (r[col[f]] ?? null))
    const has = (f: string) => col[f] !== undefined
    const name = text(get('name') ?? null)
    if (!name) {
      if (r.some((c) => text(c))) plan.skipped.push({ row, reason: 'No name' })
      return
    }

    const rec: Partial<Item> = { name }
    for (const f of ['code', 'cas', 'category', 'unit', 'supplier', 'catalogNo', 'lot', 'purity', 'hazard', 'containerSize', 'project', 'smiles', 'notes'] as const) {
      if (has(f)) rec[f] = text(get(f) ?? null)
    }
    if (has('kind')) {
      const k = text(get('kind') ?? null).toLowerCase()
      rec.kind = k.startsWith('prod') ? 'product' : k.startsWith('reag') || !k ? (k ? 'reagent' : kind) : kind
    }
    for (const f of ['quantity', 'minQuantity'] as const) {
      if (!has(f)) continue
      const raw = get(f)
      const n = typeof raw === 'number' ? raw : Number(text(raw ?? null).replace(',', '.'))
      if (text(raw ?? null) === '') rec[f] = 0
      else if (Number.isFinite(n) && n >= 0) rec[f] = n
      else plan.warnings.push({ row, note: `“${text(raw ?? null)}” is not a number; ${f === 'quantity' ? 'amount' : 'minimum'} left out` })
    }
    for (const f of ['receivedAt', 'openedAt', 'expiresAt'] as const) {
      if (!has(f)) continue
      const d = toDate(get(f) ?? null)
      if (d === null) plan.warnings.push({ row, note: `“${text(get(f) ?? null)}” is not a date; left out` })
      else rec[f] = d
    }
    if (has('private')) rec.private = ['yes', 'true', '1', 'y', 'private'].includes(text(get('private') ?? null).toLowerCase())
    if (has('synonyms')) rec.synonyms = splitList(text(get('synonyms') ?? null), ';')
    if (has('tags')) rec.tags = splitList(text(get('tags') ?? null), ',')
    if (has('links')) rec.links = toLinks(text(get('links') ?? null))
    if (has('location')) {
      const where = text(get('location') ?? null)
      const id = byPath.get(normalize(where))
      if (id) rec.sectionId = id
      else {
        rec.sectionId = ''
        if (where && normalize(where) !== 'no location yet') plan.warnings.push({ row, note: `No shelf called “${where}” on the map; imported without a location` })
      }
    }

    const id = text(get('id') ?? null)
    // No ID: a code that matches exactly one item (a LabSuit serial, a bottle label) updates that item, and leaves
    // where it stands alone, since it may have been put on its real shelf since the last import.
    const byCode = !id && rec.code ? codes.get(normalize(rec.code)) : undefined
    if (byCode && byCode.length === 1) delete rec.sectionId
    const cur = id ? existing.get(id) : byCode?.length === 1 ? byCode[0] : undefined
    if (cur) {
      const changes: Partial<Item> = {}
      for (const [k, v] of Object.entries(rec) as [keyof Item, unknown][]) {
        if (JSON.stringify(cur[k]) !== JSON.stringify(v)) (changes as Record<string, unknown>)[k] = v
      }
      if (Object.keys(changes).length) plan.updates.push({ ...changes, id: cur.id, version: cur.version })
    } else {
      plan.creates.push({ kind, ...rec })
    }
  })
  return plan
}

/** The saves for a plan, a few dozen items per save so each stays well inside Firestore's limits. */
export function importOps(plan: ImportPlan, chunk = 40): Op[] {
  const ops: Op[] = [
    ...plan.creates.map((rec): Op => ({ type: 'upsert', entity: 'items', record: { ...rec, id: newId('item') } })),
    ...plan.updates.map((rec): Op => ({ type: 'upsert', entity: 'items', record: rec })),
  ]
  const batches: Op[] = []
  for (let i = 0; i < ops.length; i += chunk) batches.push({ type: 'batch', ops: ops.slice(i, i + chunk) })
  return batches
}

// ---- Full download (backup) ----

export interface Backup {
  app: 'lab-storage'
  version: 1
  exportedAt: string
  data: Snapshot
  settings: LabSettings
}

export const makeBackup = (data: Snapshot, settings: LabSettings, now = new Date()): Backup => ({ app: 'lab-storage', version: 1, exportedAt: now.toISOString(), data, settings })

/** Reads a backup file's text; throws with a readable message when it isn't one. */
export function readBackup(json: string): Backup {
  let b: Partial<Backup>
  try {
    b = JSON.parse(json)
  } catch {
    throw new Error('This file is not a backup from this app (it is not JSON).')
  }
  if (b.app !== 'lab-storage' || !b.data || !Array.isArray(b.data.rooms)) throw new Error('This file is not a backup from this app.')
  const empty = { rooms: [], units: [], sections: [], items: [], reorder: [] }
  return { ...(b as Backup), data: { ...empty, ...b.data } }
}

/** A backup is restored only into an empty database; private items only to their owner (the rules allow no more). */
export function restoreData(b: Backup, db: Snapshot, uid: string): { data: Snapshot; leftOut: number } | { problem: string } {
  if (!isEmptySnapshot(db)) return { problem: 'A backup can only be restored into an empty database. Import its items from an Excel file instead.' }
  const items = b.data.items.filter((i) => !i.private || i.owner === uid)
  return { data: { ...b.data, items }, leftOut: b.data.items.length - items.length }
}
