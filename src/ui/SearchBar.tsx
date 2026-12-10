import { Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useStore } from '@/data/store'
import { fmtAmount } from '@/lib/items'
import { search, type Hit } from '@/lib/search'

export function SearchBar() {
  const db = useStore((s) => s.db)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const hits = useMemo(() => search(db, query), [db, query])

  const choose = (hit: Hit) => {
    const { select } = useStore.getState()
    if (hit.kind === 'item') select(hit.unit.id, hit.section.id)
    else select(hit.unit.id, null)
    setOpen(false)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }

  return (
    <div className="relative w-full max-w-md">
      <div className="flex h-11 items-center gap-2 rounded-xl bg-card/95 px-3 shadow-md ring-1 ring-border backdrop-blur focus-within:ring-2 focus-within:ring-brand-teal">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, hits.length - 1))
            else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
            else if (e.key === 'Enter' && hits[active]) choose(hits[active])
            else if (e.key === 'Escape') setOpen(false)
          }}
          placeholder="Find an item or a cabinet…"
          aria-label="Search inventory"
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
        />
        {query && (
          <button aria-label="Clear search" onClick={() => setQuery('')} className="rounded p-1 text-muted-foreground hover:text-foreground/80">
            <X className="size-4" />
          </button>
        )}
      </div>

      {open && query.trim() && (
        <div className="absolute inset-x-0 top-12 z-30 max-h-[min(60vh,420px)] overflow-y-auto rounded-xl bg-card py-1 shadow-lg ring-1 ring-border">
          {hits.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">Nothing matches “{query}”.</p>}
          {hits.map((hit, i) => (
            <button
              key={hit.kind === 'item' ? hit.item.id : hit.unit.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(hit)}
              onMouseEnter={() => setActive(i)}
              className={`flex w-full items-baseline gap-3 px-4 py-2.5 text-left ${i === active ? 'bg-brand-teal/10' : ''}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">
                  {hit.kind === 'item' ? hit.item.name : hit.unit.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{hit.path}</span>
              </span>
              {hit.kind === 'item' ? (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {fmtAmount(hit.item.quantity, hit.item.unit)}
                </span>
              ) : (
                <span className="shrink-0 text-[11px] font-medium text-muted-foreground uppercase">Unit</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
