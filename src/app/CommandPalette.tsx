// Ctrl+K: find any item, cabinet, page or action from anywhere in the app.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Box, FlaskRound, Hexagon, Plus, ShoppingCart } from 'lucide-react'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { useStore } from '@/data/store'
import type { Item } from '@/data/types'
import { STORAGE_TYPES } from '@/data/types'
import { KIND_LABEL, placesOf } from '@/lib/items'
import { normalize } from '@/lib/search'
import { NAV_BOTTOM, NAV_GROUPS } from './nav'
import { useUi } from './ui-store'

const ACTIONS = [
  { label: 'Add a reagent', to: '/reagents/new', icon: FlaskRound },
  { label: 'Add a product', to: '/products/new', icon: Hexagon },
  { label: 'We need more… (reorder list)', to: '/reorder?new=1', icon: ShoppingCart },
]
const PAGES = [...NAV_GROUPS.flatMap((g) => g.items), ...NAV_BOTTOM]
const MAX_ITEMS = 12

/** Every word must appear in the item's names, CAS, code or category; name matches come first. */
export function findItems(items: Item[], query: string): Item[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const scored: { item: Item; score: number }[] = []
  for (const item of items) {
    const name = normalize(item.name)
    const hay = [name, ...item.synonyms, item.cas, item.code, item.category].map(normalize).join(' ')
    if (!words.every((w) => hay.includes(w))) continue
    scored.push({ item, score: name.startsWith(words[0]) ? 0 : name.includes(words[0]) ? 1 : 2 })
  }
  return scored.sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name)).map((s) => s.item)
}

export function CommandPalette() {
  const { paletteOpen, setPaletteOpen } = useUi()
  const db = useStore((s) => s.db)
  const navigate = useNavigate()
  const [query, setQuery] = useState('')

  // Ctrl+K / Cmd+K anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey) {
        e.preventDefault()
        setPaletteOpen(!useUi.getState().paletteOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setPaletteOpen])

  const places = useMemo(() => placesOf(db), [db])
  const items = useMemo(() => findItems(db.items, query).slice(0, MAX_ITEMS), [db.items, query])
  const units = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean)
    if (!words.length) return []
    const rooms = new Map(db.rooms.map((r) => [r.id, r]))
    return db.units
      .filter((u) => STORAGE_TYPES.includes(u.type))
      .map((u) => ({ unit: u, room: rooms.get(u.roomId) }))
      .filter(({ unit, room }) => words.every((w) => normalize(unit.name + ' ' + (room?.name ?? '')).includes(w)))
      .slice(0, 6)
  }, [db.units, db.rooms, query])
  const q = normalize(query)
  const pages = PAGES.filter((p) => !q || normalize(p.label).includes(q))
  const actions = ACTIONS.filter((a) => !q || normalize(a.label).includes(q))

  const go = (to: string) => {
    setPaletteOpen(false)
    setQuery('')
    navigate(to)
  }

  return (
    <CommandDialog
      open={paletteOpen}
      onOpenChange={(o) => {
        setPaletteOpen(o)
        if (!o) setQuery('')
      }}
      title="Quick find"
      description="Find an item, a cabinet, a page or an action"
      className="sm:max-w-xl"
      shouldFilter={false}
    >
      {/* Our own matching (names, synonyms, CAS, code); cmdk only handles the keyboard. */}
      <CommandInput value={query} onValueChange={setQuery} placeholder="Find a reagent, product, cabinet or page…" />
      <CommandList className="max-h-[60vh]">
        <CommandEmpty>Nothing found for “{query}”.</CommandEmpty>
        {items.length > 0 && (
          <CommandGroup heading="Reagents and products">
            {items.map((i) => (
              <CommandItem key={i.id} value={'item-' + i.id} onSelect={() => go(`${KIND_LABEL[i.kind].path}/${i.id}`)}>
                {i.kind === 'reagent' ? <FlaskRound /> : <Hexagon />}
                <div className="min-w-0 flex-1">
                  <div className="truncate" dir="auto">
                    {i.name}
                    {i.cas && <span className="ml-2 font-mono text-xs text-muted-foreground">{i.cas}</span>}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">{places.get(i.sectionId)?.path ?? 'No location yet'}</div>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {units.length > 0 && (
          <CommandGroup heading="On the map">
            {units.map(({ unit, room }) => (
              <CommandItem
                key={unit.id}
                value={'unit-' + unit.id}
                onSelect={() => {
                  useStore.getState().select(unit.id, null, true)
                  go('/map')
                }}
              >
                <Box />
                <span className="truncate">{unit.name}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{room?.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {actions.length > 0 && (
          <CommandGroup heading="Actions">
            {actions.map((a) => (
              <CommandItem key={a.to} value={'action-' + a.to} onSelect={() => go(a.to)}>
                <Plus />
                {a.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {pages.length > 0 && (
          <CommandGroup heading="Pages">
            {pages.map((p) => (
              <CommandItem key={p.to} value={'page-' + p.to} onSelect={() => go(p.to)}>
                <p.icon />
                {p.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  )
}
