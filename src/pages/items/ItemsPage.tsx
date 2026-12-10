import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Download, Loader2, MapPin, Plus, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/app/PageHeader'
import { StructureImage } from '@/components/chem/StructureImage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useStore } from '@/data/store'
import type { Item, ItemKind } from '@/data/types'
import { downloadItemsXlsx } from '@/lib/exportItems'
import {
  activeFilterCount,
  ago,
  filterItems,
  filterOptions,
  filtersFromParams,
  filtersToParams,
  fmtAmount,
  isLow,
  KIND_LABEL,
  NO_FILTERS,
  placeOptions,
  placesOf,
  sortItems,
  todayISO,
  type ItemFilters,
  type Place,
  type SortKey,
} from '@/lib/items'
import { cn } from '@/lib/utils'
import { FilterSelect, ItemBadges } from './parts'

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'updated', label: 'Recently changed' },
  { value: 'amount', label: 'Amount (low first)' },
  { value: 'place', label: 'Location' },
]

export function ItemsPage({ kind }: { kind: ItemKind }) {
  const db = useStore((s) => s.db)
  const status = useStore((s) => s.status)
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const [exporting, setExporting] = useState(false)
  const label = KIND_LABEL[kind]

  const filters = filtersFromParams(params)
  const sort = (SORTS.find((s) => s.value === params.get('sort'))?.value ?? 'name') as SortKey
  const places = useMemo(() => placesOf(db), [db])
  const options = useMemo(() => filterOptions(db.items, kind), [db.items, kind])
  const where = useMemo(() => placeOptions(db), [db])
  const total = db.items.filter((i) => i.kind === kind).length
  const shown = useMemo(() => sortItems(filterItems(db.items, kind, filters, places), sort, places), [db.items, kind, places, sort, params]) // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayISO()

  const setFilters = (patch: Partial<ItemFilters>) => setParams(filtersToParams({ ...filters, ...patch }, params), { replace: true })
  const clear = () => setParams(filtersToParams(NO_FILTERS, params), { replace: true })
  const filtered = activeFilterCount(filters) > 0 || filters.q !== ''

  const exportXlsx = async () => {
    setExporting(true)
    try {
      await downloadItemsXlsx(shown, places, `${label.many.toLowerCase()}-${today}.xlsx`)
      toast.success(`Exported ${shown.length} ${label.many.toLowerCase()}`)
    } catch (e) {
      toast.error('Export failed: ' + (e as Error).message)
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <PageHeader
        help="finding"
        eyebrow="Inventory"
        title={label.many}
        description={
          kind === 'reagent'
            ? 'Chemicals and supplies the lab bought or was given.'
            : 'Compounds made in the lab. New products start as private: only you see them until you share them with the lab.'
        }
        actions={
          <>
            <Button variant="outline" onClick={exportXlsx} disabled={exporting || shown.length === 0}>
              {exporting ? <Loader2 className="animate-spin" /> : <Download />} Export to Excel
            </Button>
            <Button asChild>
              <Link to={`${label.path}/new`}>
                <Plus /> Add {label.one}
              </Link>
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1 basis-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filters.q}
            onChange={(e) => setFilters({ q: e.target.value })}
            placeholder="Search name, CAS, code, supplier, notes, location…"
            aria-label={`Search ${label.many.toLowerCase()}`}
            className="h-8 pl-8"
          />
        </div>
        {options.categories.length > 0 && (
          <FilterSelect label="Category" anyLabel="Any category" value={filters.category} onChange={(category) => setFilters({ category })} options={options.categories.map((c) => ({ value: c, label: c }))} />
        )}
        <FilterSelect
          label="Where"
          anyLabel="Anywhere"
          value={filters.place}
          onChange={(place) => setFilters({ place })}
          options={[...where, { value: 'none', label: 'No location yet', depth: 0 }]}
        />
        {options.owners.length > 1 && <FilterSelect label="Owner" anyLabel="Anyone's" value={filters.owner} onChange={(owner) => setFilters({ owner })} options={options.owners} />}
        <FilterSelect
          label="Lab or private"
          anyLabel="Lab and private"
          value={filters.visibility}
          onChange={(v) => setFilters({ visibility: v as ItemFilters['visibility'] })}
          options={[
            { value: 'lab', label: 'Lab items' },
            { value: 'private', label: 'My private items' },
          ]}
        />
        {options.projects.length > 0 && (
          <FilterSelect label="Project" anyLabel="Any project" value={filters.project} onChange={(project) => setFilters({ project })} options={options.projects.map((p) => ({ value: p, label: p }))} />
        )}
        {options.tags.length > 0 && <FilterSelect label="Tag" anyLabel="Any tag" value={filters.tag} onChange={(tag) => setFilters({ tag })} options={options.tags.map((t) => ({ value: t, label: t }))} />}
        <label className="flex h-8 items-center gap-2 rounded-md border px-2.5 text-sm">
          <Switch checked={filters.low} onCheckedChange={(low) => setFilters({ low })} aria-label="Only low stock" />
          Low stock
        </label>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clear}>
            <X /> Clear
          </Button>
        )}
      </div>

      <div className="mb-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="tabular" aria-live="polite">
          {filtered ? `${shown.length} of ${total}` : `${total}`} {total === 1 ? label.one : label.many.toLowerCase()}
        </span>
        <span className="flex items-center gap-1.5">
          Sort
          <FilterSelect
            label="Sort by"
            anyLabel="Name"
            value={sort === 'name' ? '' : sort}
            onChange={(v) => setParams((p) => (v ? (p.set('sort', v), p) : (p.delete('sort'), p)), { replace: true })}
            options={SORTS.slice(1)}
            className="h-7 border-transparent bg-transparent text-xs shadow-none data-[size=sm]:h-7"
          />
        </span>
      </div>

      {status === 'loading' && total === 0 ? (
        <div className="space-y-2" aria-busy>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : total === 0 ? (
        <Empty kind={kind} />
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <p className="font-medium">Nothing matches</p>
          <p className="mt-1 text-sm text-muted-foreground">Try another word, or clear the filters.</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={clear}>
            Clear filters
          </Button>
        </div>
      ) : (
        <ItemTable items={shown} places={places} today={today} onOpen={(i) => navigate(`${label.path}/${i.id}`)} />
      )}
    </>
  )
}

function Empty({ kind }: { kind: ItemKind }) {
  const label = KIND_LABEL[kind]
  return (
    <div className="rounded-xl border border-dashed p-10 text-center">
      <p className="font-heading text-lg font-medium">No {label.many.toLowerCase()} yet</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
        {kind === 'reagent'
          ? 'Add the bottles on the shelves: name, amount and where they are. PubChem can fill in the rest.'
          : 'Add something you made, with its amount and where it is stored.'}
      </p>
      <Button asChild className="mt-5">
        <Link to={`${label.path}/new`}>
          <Plus /> Add {label.one}
        </Link>
      </Button>
    </div>
  )
}

/** Table on wide screens, a list of cards on phones. Rows open the item. */
function ItemTable({ items, places, today, onOpen }: { items: Item[]; places: Map<string, Place>; today: string; onOpen: (i: Item) => void }) {
  return (
    <div data-tour="items-list" className="overflow-hidden rounded-xl border bg-card">
      <table className="w-full text-sm">
        <thead className="hidden border-b bg-muted/40 text-left text-xs text-muted-foreground md:table-header-group">
          <tr>
            <th className="w-20 py-2 pl-4"><span className="sr-only">Structure</span></th>
            <th className="px-3 py-2 font-medium">Name</th>
            <th className="px-3 py-2 font-medium">Category</th>
            <th className="px-3 py-2 text-right font-medium">Amount</th>
            <th className="px-3 py-2 font-medium">Location</th>
            <th className="px-4 py-2 text-right font-medium">Changed</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {items.map((i) => {
            const place = places.get(i.sectionId)
            const when = i.updatedAt || i.createdAt
            return (
              <tr
                key={i.id}
                tabIndex={0}
                onClick={() => onOpen(i)}
                onKeyDown={(e) => e.key === 'Enter' && onOpen(i)}
                className="grid cursor-pointer grid-cols-[1fr_auto] gap-x-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-brand-teal/5 md:table-row md:p-0"
              >
                <td className="hidden py-1.5 pl-4 md:table-cell">
                  {i.smiles ? <StructureImage smiles={i.smiles} label={i.name} className="h-12 w-16" /> : <div className="h-12 w-16" />}
                </td>
                <td className="min-w-0 md:px-3 md:py-2.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link to={i.id} relative="path" className="font-medium hover:text-brand-teal" dir="auto" onClick={(e) => e.stopPropagation()}>
                      {i.name || 'Unnamed'}
                    </Link>
                    <ItemBadges item={i} today={today} />
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {[i.code, i.cas, i.supplier].filter(Boolean).join(' · ') || (i.synonyms[0] ?? '')}
                  </div>
                </td>
                <td className="hidden px-3 py-2.5 text-muted-foreground md:table-cell">{i.category}</td>
                <td className={cn('tabular text-right whitespace-nowrap md:px-3 md:py-2.5', isLow(i) && 'font-medium text-amber-700 dark:text-amber-300')}>
                  {fmtAmount(i.quantity, i.unit)}
                  {i.minQuantity > 0 && <div className="text-[0.7rem] font-normal text-muted-foreground">min {fmtAmount(i.minQuantity, i.unit)}</div>}
                </td>
                <td className="col-span-2 mt-1 min-w-0 text-xs md:mt-0 md:table-cell md:px-3 md:py-2.5 md:text-sm">
                  {place ? (
                    <span className="flex min-w-0 items-center gap-1 text-muted-foreground md:block">
                      <MapPin className="size-3 shrink-0 md:hidden" />
                      <span className="truncate md:text-foreground">
                        {place.unit.name} › {place.section.label}
                      </span>
                      <span className="hidden text-xs text-muted-foreground md:block">{place.room.name}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground italic">No location yet</span>
                  )}
                </td>
                <td className="hidden px-4 py-2.5 text-right text-xs whitespace-nowrap text-muted-foreground md:table-cell">
                  {when ? ago(when) : ''}
                  {i.updatedBy && i.updatedBy !== 'starter' && <div>{i.updatedBy}</div>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
