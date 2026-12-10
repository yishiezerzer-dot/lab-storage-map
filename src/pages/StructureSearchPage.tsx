import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Loader2, PenLine, X } from 'lucide-react'
import { PageHeader } from '@/app/PageHeader'
import { StructureEditorDialog } from '@/components/chem/StructureField'
import { StructureImage, StructureSvg } from '@/components/chem/StructureImage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useStore } from '@/data/store'
import type { Item } from '@/data/types'
import { chem } from '@/lib/chem/chemClient'
import type { SearchHit, SearchMode } from '@/lib/chem/rdkit.worker'
import { KIND_LABEL, placesOf } from '@/lib/items'
import { cn } from '@/lib/utils'

const MODES: { value: SearchMode; label: string; hint: string }[] = [
  { value: 'substructure', label: 'Contains', hint: 'Items whose structure contains what you drew. SMARTS works too, e.g. [#7]C(=O)O or *P(=O)(O)O.' },
  { value: 'similarity', label: 'Similar', hint: 'Items with a similar structure (Tanimoto similarity of Morgan fingerprints).' },
  { value: 'exact', label: 'Exact', hint: 'The same compound, with or without stereochemistry.' },
]

export function StructureSearchPage() {
  const items = useStore((s) => s.db.items)
  const db = useStore((s) => s.db)
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const mode = (MODES.find((m) => m.value === params.get('mode'))?.value ?? 'substructure') as SearchMode
  const category = params.get('category') ?? ''
  const [stereo, setStereo] = useState(false)
  const [threshold, setThreshold] = useState(0.5)
  const [drawing, setDrawing] = useState(false)
  const [state, setState] = useState<{ key: string; ok: boolean; hits: SearchHit[] } | null>(null)

  const setParam = (key: string, value: string) =>
    setParams(
      (p) => {
        if (value) p.set(key, value)
        else p.delete(key)
        return p
      },
      { replace: true },
    )

  const withStructure = useMemo(() => items.filter((i) => i.smiles), [items])
  const categories = useMemo(() => [...new Set(withStructure.map((i) => i.category).filter(Boolean))].sort(), [withStructure])
  const places = useMemo(() => placesOf(db), [db])
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])

  // Search in the RDKit worker; a short pause after typing so each key press doesn't start a search.
  const key = JSON.stringify([query, mode, stereo, threshold, withStructure.map((i) => i.id + i.smiles)])
  useEffect(() => {
    if (!query.trim()) return
    let alive = true
    const t = setTimeout(() => {
      chem()
        .search(
          withStructure.map((i) => ({ id: i.id, smiles: i.smiles })),
          query,
          mode,
          stereo,
          threshold,
        )
        .then((r) => alive && setState({ key, ok: r.ok, hits: r.hits }))
        .catch(() => alive && setState({ key, ok: false, hits: [] }))
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const searching = !!query.trim() && state?.key !== key
  const hits: SearchHit[] = query.trim()
    ? (state?.key === key ? state.hits : [])
    : withStructure.map((i) => ({ id: i.id, score: 1 })).sort((a, b) => byId.get(a.id)!.name.localeCompare(byId.get(b.id)!.name))
  const shown = hits.filter((h) => byId.has(h.id) && (!category || byId.get(h.id)!.category === category))

  return (
    <>
      <PageHeader help="structures" eyebrow="Find & organize" title="Structure search" description="Draw or paste a structure to find reagents and products that contain it, look like it, or are exactly it." />

      <div className="mb-5 grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-[14rem_1fr] md:p-5">
        <button
          type="button"
          onClick={() => setDrawing(true)}
          className="flex h-36 items-center justify-center overflow-hidden rounded-lg border bg-background/60 transition-colors hover:border-brand-teal/60"
          aria-label={query ? 'Edit the drawn query' : 'Draw a structure to search for'}
        >
          {query ? (
            <StructureImage smiles={query} className="h-full w-full p-2" label="Search query" />
          ) : (
            <span className="flex flex-col items-center gap-1 text-sm text-muted-foreground">
              <PenLine className="size-5" /> Click to draw
            </span>
          )}
        </button>

        <div className="grid content-start gap-3">
          <div className="flex gap-2">
            <Input value={query} onChange={(e) => setParam('q', e.target.value)} placeholder="…or type SMILES or SMARTS, e.g. C(=O)O" className="font-mono" aria-label="Structure to search for (SMILES or SMARTS)" />
            {query && (
              <Button variant="ghost" size="icon" aria-label="Clear the search" onClick={() => setParam('q', '')}>
                <X />
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div role="radiogroup" aria-label="Kind of search" className="inline-flex overflow-hidden rounded-md border">
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={mode === m.value}
                  onClick={() => setParam('mode', m.value === 'substructure' ? '' : m.value)}
                  className={cn('px-3 py-1.5 text-sm not-first:border-l', mode === m.value ? 'bg-brand-teal text-white' : 'hover:bg-muted')}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={stereo} onCheckedChange={setStereo} /> Match stereochemistry
            </label>
            {mode === 'similarity' && (
              <label className="flex items-center gap-2 text-sm">
                At least
                <input type="range" min={0.2} max={0.95} step={0.05} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="accent-brand-teal" aria-label="Minimum similarity" />
                <span className="tabular w-9">{Math.round(threshold * 100)}%</span>
              </label>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{MODES.find((m) => m.value === mode)?.hint}</p>
        </div>
      </div>

      {categories.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="Category">
          {['', ...categories].map((c) => (
            <button
              key={c || 'all'}
              type="button"
              aria-pressed={category === c}
              onClick={() => setParam('category', c)}
              className={cn('rounded-full border px-3 py-1 text-sm transition-colors', category === c ? 'border-brand-teal bg-brand-teal text-white' : 'hover:border-brand-teal/60')}
            >
              {c || 'All categories'}
            </button>
          ))}
        </div>
      )}

      <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
        {searching ? (
          <>
            <Loader2 className="size-3.5 animate-spin" /> Searching…
          </>
        ) : query.trim() && state && !state.ok ? (
          <span className="text-brand-crimson">
            {mode === 'substructure' ? 'That isn’t a structure or SMARTS pattern RDKit can read.' : 'Similar and exact search need a real structure, not a SMARTS pattern.'}
          </span>
        ) : (
          <span>
            {query.trim() ? `${shown.length} found` : `${shown.length} items with a structure`}
            {category && ` in ${category}`}
          </span>
        )}
      </div>

      {withStructure.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No items have a structure yet. Add one in an item's form (Draw, Paste or Fill from PubChem).
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((h) => (
            <Hit key={h.id} hit={h} item={byId.get(h.id)!} place={places.get(byId.get(h.id)!.sectionId)?.path} showScore={mode === 'similarity' && !!query.trim()} />
          ))}
        </ul>
      )}

      <StructureEditorDialog open={drawing} onOpenChange={setDrawing} initial={query || null} title="Draw what to search for" useLabel="Search for this" onUse={async (mol) => setParam('q', (await chem().analyze(mol))?.smiles ?? '')} />
    </>
  )
}

function Hit({ hit, item, place, showScore }: { hit: SearchHit; item: Item; place?: string; showScore: boolean }) {
  const [svg, setSvg] = useState<string | null>(null)
  const atoms = hit.atoms?.join(',')
  // Substructure hits are drawn with the matching atoms highlighted.
  useEffect(() => {
    if (!hit.atoms?.length) return
    let alive = true
    chem()
      .highlight(item.smiles, hit.atoms)
      .then((s) => alive && setSvg(s))
    return () => {
      alive = false
    }
  }, [item.smiles, atoms]) // eslint-disable-line react-hooks/exhaustive-deps
  const label = KIND_LABEL[item.kind]
  return (
    <li>
      <Link to={`${label.path}/${item.id}`} className="flex h-full flex-col rounded-xl border bg-card p-3 transition-colors hover:border-brand-teal/60">
        {hit.atoms?.length && svg ? <StructureSvg svg={svg} label={item.name} className="h-32 w-full" /> : <StructureImage smiles={item.smiles} label={item.name} className="h-32 w-full" />}
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <span className="truncate font-medium" dir="auto">
            {item.name}
          </span>
          {showScore && <span className="tabular shrink-0 text-xs text-brand-teal">{Math.round(hit.score * 100)}%</span>}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {label.one[0].toUpperCase() + label.one.slice(1)}
          {item.category && ` · ${item.category}`}
        </div>
        <div className="mt-0.5 truncate text-xs text-muted-foreground">{place ?? 'No location yet'}</div>
      </Link>
    </li>
  )
}
