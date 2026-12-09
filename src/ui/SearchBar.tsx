import { Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useStore } from '@/data/store'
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
      <div className="flex h-11 items-center gap-2 rounded-xl bg-white/95 px-3 shadow-md ring-1 ring-slate-200 backdrop-blur focus-within:ring-2 focus-within:ring-blue-500">
        <Search className="size-4 shrink-0 text-slate-400" />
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
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 outline-none placeholder:text-slate-400"
        />
        {query && (
          <button aria-label="Clear search" onClick={() => setQuery('')} className="rounded p-1 text-slate-400 hover:text-slate-700">
            <X className="size-4" />
          </button>
        )}
      </div>

      {open && query.trim() && (
        <div className="absolute inset-x-0 top-12 z-30 max-h-[min(60vh,420px)] overflow-y-auto rounded-xl bg-white py-1 shadow-lg ring-1 ring-slate-200">
          {hits.length === 0 && <p className="px-4 py-3 text-sm text-slate-500">Nothing matches “{query}”.</p>}
          {hits.map((hit, i) => (
            <button
              key={hit.kind === 'item' ? hit.item.id : hit.unit.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(hit)}
              onMouseEnter={() => setActive(i)}
              className={`flex w-full items-baseline gap-3 px-4 py-2.5 text-left ${i === active ? 'bg-blue-50' : ''}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900">
                  {hit.kind === 'item' ? hit.item.name : hit.unit.name}
                </span>
                <span className="block truncate text-xs text-slate-500">{hit.path}</span>
              </span>
              {hit.kind === 'item' ? (
                <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                  {hit.item.quantity} {hit.item.unit}
                </span>
              ) : (
                <span className="shrink-0 text-[11px] font-medium text-slate-400 uppercase">Unit</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
