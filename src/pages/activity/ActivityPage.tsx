// Activity: every change, newest first, grouped by day, with filters (kept in the address) and "Show older".
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Loader2, X } from 'lucide-react'
import { PageHeader } from '@/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { backend } from '@/data/backend'
import { useStore } from '@/data/store'
import type { ActivityEntry } from '@/data/types'
import { normalize } from '@/lib/search'
import { FilterSelect } from '@/pages/items/parts'
import { ChangeLine } from './ChangeLine'

const PAGE = 100

const KINDS: { value: string; label: string; match: (a: ActivityEntry) => boolean }[] = [
  { value: 'added', label: 'Added', match: (a) => a.action === 'create' },
  { value: 'used', label: 'Used or amount changed', match: (a) => a.action === 'use' || a.action === 'adjust' },
  { value: 'edited', label: 'Edited or moved', match: (a) => a.action === 'update' || a.action === 'move' },
  { value: 'deleted', label: 'Deleted', match: (a) => a.action === 'delete' },
]
const WHAT: { value: string; label: string; match: (a: ActivityEntry) => boolean }[] = [
  { value: 'items', label: 'Reagents and products', match: (a) => a.entity === 'items' },
  { value: 'reorder', label: 'Reorder list', match: (a) => a.entity === 'reorder' },
  { value: 'layout', label: 'Map layout', match: (a) => a.entity === 'rooms' || a.entity === 'units' || a.entity === 'sections' || a.entity === 'all' },
]

const dayKey = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function dayTitle(key: string, today: string, yesterday: string) {
  if (key === today) return 'Today'
  if (key === yesterday) return 'Yesterday'
  return new Date(key + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

export function ActivityPage() {
  const recent = useStore((s) => s.activity)
  const items = useStore((s) => s.db.items)
  const status = useStore((s) => s.status)
  const [params, setParams] = useSearchParams()
  const [older, setOlder] = useState<ActivityEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  const who = params.get('who') ?? ''
  const kind = params.get('kind') ?? ''
  const what = params.get('what') ?? ''
  const q = params.get('q') ?? ''
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const all = useMemo(() => {
    const seen = new Set<string>()
    return [...recent, ...older].filter((a) => !seen.has(a.id) && seen.add(a.id)).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  }, [recent, older])
  const people = useMemo(() => {
    const m = new Map<string, string>()
    for (const a of all) if (a.uid && !m.has(a.uid)) m.set(a.uid, a.who || 'Someone')
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))
  }, [all])

  const words = normalize(q).split(/\s+/).filter(Boolean)
  const shown = all.filter(
    (a) =>
      (!who || a.uid === who) &&
      (!kind || KINDS.find((k) => k.value === kind)?.match(a)) &&
      (!what || WHAT.find((w) => w.value === what)?.match(a)) &&
      words.every((w) => normalize(`${a.name} ${a.details}`).includes(w)),
  )
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])

  const now = new Date()
  const today = dayKey(now.toISOString())
  const yesterday = dayKey(new Date(now.getTime() - 864e5).toISOString())
  const groups: { key: string; entries: ActivityEntry[] }[] = []
  for (const a of shown) {
    const key = dayKey(a.at)
    if (groups.at(-1)?.key !== key) groups.push({ key, entries: [] })
    groups.at(-1)!.entries.push(a)
  }

  const filtered = !!(who || kind || what || q)
  const loadOlder = async () => {
    const oldest = all.filter((a) => !a.private).at(-1)
    if (!oldest) return setDone(true)
    setLoading(true)
    try {
      const more = await backend.olderActivity(oldest.at, PAGE)
      setOlder((o) => [...o, ...more])
      if (more.length < PAGE) setDone(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <PageHeader help="members-settings" eyebrow="Find & organize" title="Activity" description="Every change in the lab: who added, used, moved or edited what, and when." />
      <div className="brand-band mb-6" />

      <div className="mb-5 flex flex-wrap gap-2">
        <Input value={q} onChange={(e) => set('q', e.target.value)} placeholder="Search by item or detail" className="h-8 w-full lg:w-auto lg:flex-1" aria-label="Search the changes" />
        <FilterSelect label="Person" value={who} onChange={(v) => set('who', v)} options={people} anyLabel="Everyone" />
        <FilterSelect label="Kind of change" value={kind} onChange={(v) => set('kind', v)} options={KINDS} anyLabel="Any change" />
        <FilterSelect label="What changed" value={what} onChange={(v) => set('what', v)} options={WHAT} anyLabel="Anything" />
        {filtered && (
          <Button variant="ghost" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
            <X /> Clear
          </Button>
        )}
      </div>

      {status === 'loading' && all.length === 0 ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {filtered ? 'No changes match these filters.' : 'No changes yet. Everything people add, move, use or edit shows up here.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`day-${g.key}`}>
              <h2 id={`day-${g.key}`} className="mb-1.5 flex items-center gap-2 font-heading text-[0.95rem] font-medium">
                {dayTitle(g.key, today, yesterday)}
                <span className="tabular rounded-full bg-muted px-2 text-xs font-normal text-muted-foreground">{g.entries.length}</span>
              </h2>
              <ul className="grid grid-cols-1 gap-0.5 rounded-xl border bg-card p-2">
                {g.entries.map((a) => (
                  <ChangeLine key={a.id} entry={a} item={a.entity === 'items' ? byId.get(a.entityId) : undefined} time="clock" />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {all.length > 0 && (
        <div className="mt-6 text-center">
          {done ? (
            <p className="text-sm text-muted-foreground">That’s everything: the first change is the last one shown.</p>
          ) : (
            <Button variant="outline" onClick={() => void loadOlder()} disabled={loading}>
              {loading && <Loader2 className="animate-spin" />} Show older changes
            </Button>
          )}
        </div>
      )}
    </>
  )
}
