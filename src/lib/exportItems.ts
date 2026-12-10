// Excel export of the Reagents / Products lists. The spreadsheet library is loaded only when exporting.
import type { Item } from '@/data/types'
import type { Place } from './items'

type Cell = string | number
interface Column {
  header: string
  width: number
  value: (i: Item, place?: Place) => Cell
}

const COLUMNS: Column[] = [
  { header: 'Name', width: 32, value: (i) => i.name },
  { header: 'Kind', width: 9, value: (i) => i.kind },
  { header: 'Code', width: 10, value: (i) => i.code },
  { header: 'CAS', width: 12, value: (i) => i.cas },
  { header: 'Category', width: 16, value: (i) => i.category },
  { header: 'Amount', width: 9, value: (i) => i.quantity },
  { header: 'Unit', width: 9, value: (i) => i.unit },
  { header: 'Minimum', width: 9, value: (i) => i.minQuantity || '' },
  { header: 'Location', width: 40, value: (_i, p) => p?.path ?? 'No location yet' },
  { header: 'Supplier', width: 16, value: (i) => i.supplier },
  { header: 'Catalog no.', width: 12, value: (i) => i.catalogNo },
  { header: 'Lot', width: 10, value: (i) => i.lot },
  { header: 'Purity', width: 9, value: (i) => i.purity },
  { header: 'Hazard', width: 12, value: (i) => i.hazard },
  { header: 'Container', width: 10, value: (i) => i.containerSize },
  { header: 'Received', width: 11, value: (i) => i.receivedAt },
  { header: 'Opened', width: 11, value: (i) => i.openedAt },
  { header: 'Expires', width: 11, value: (i) => i.expiresAt },
  { header: 'Private', width: 8, value: (i) => (i.private ? 'yes' : '') },
  { header: 'Owner', width: 16, value: (i) => i.ownerName },
  { header: 'Synonyms', width: 24, value: (i) => i.synonyms.join('; ') },
  { header: 'Tags', width: 16, value: (i) => i.tags.join(', ') },
  { header: 'Project', width: 16, value: (i) => i.project },
  { header: 'SMILES', width: 24, value: (i) => i.smiles },
  { header: 'Notes', width: 32, value: (i) => i.notes },
  { header: 'Links', width: 32, value: (i) => i.links.map((l) => (l.label ? `${l.label}: ${l.url}` : l.url)).join('\n') },
  { header: 'Last changed by', width: 16, value: (i) => i.updatedBy },
  { header: 'Last changed', width: 18, value: (i) => (i.updatedAt ? i.updatedAt.slice(0, 16).replace('T', ' ') : '') },
  // Lets an edited copy of this file be imported back as changes to the same items.
  { header: 'ID', width: 14, value: (i) => i.id },
]

/** Header row plus one row per item, as plain values (tested without the spreadsheet library). */
export function itemRows(items: Item[], places: Map<string, Place>): Cell[][] {
  return [COLUMNS.map((c) => c.header), ...items.map((i) => COLUMNS.map((c) => c.value(i, places.get(i.sectionId))))]
}

export async function downloadItemsXlsx(items: Item[], places: Map<string, Place>, fileName: string) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const [header, ...rows] = itemRows(items, places)
  const data = [header.map((value) => ({ value, fontWeight: 'bold' as const })), ...rows]
  await writeExcelFile(data, { columns: COLUMNS.map((c) => ({ width: c.width })), stickyRowsCount: 1 }).toFile(fileName)
}
