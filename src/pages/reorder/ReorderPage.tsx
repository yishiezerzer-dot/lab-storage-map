import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Check, PackageCheck, Plus, ShoppingCart, Truck, X } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/app/PageHeader'
import { Button } from '@/components/ui/button'
import { useStore } from '@/data/store'
import type { ReorderRequest, ReorderStatus } from '@/data/types'
import { ago, KIND_LABEL } from '@/lib/items'
import { cn } from '@/lib/utils'
import { confirmAction } from '@/ui/confirm'
import { ReorderDialog } from './ReorderDialog'

const GROUPS: { status: ReorderStatus; title: string; empty: string }[] = [
  { status: 'needed', title: 'Needed', empty: 'Nothing waiting to be ordered.' },
  { status: 'ordered', title: 'Ordered', empty: 'Nothing on its way.' },
  { status: 'arrived', title: 'Arrived', empty: 'Nothing arrived recently.' },
]

/** Arrived lines older than this are hidden behind "Show older". */
const RECENT_DAYS = 30

export function ReorderPage() {
  const reorder = useStore((s) => s.db.reorder)
  const items = useStore((s) => s.db.items)
  const [params, setParams] = useSearchParams()
  const [showOld, setShowOld] = useState(false)
  const adding = params.get('new') === '1'
  const linked = items.find((i) => i.id === params.get('item'))
  const setAdding = (open: boolean) =>
    setParams(
      (p) => {
        if (open) p.set('new', '1')
        else (p.delete('new'), p.delete('item'))
        return p
      },
      { replace: true },
    )

  const cutoff = new Date(Date.now() - RECENT_DAYS * 864e5).toISOString()
  const sorted = [...reorder].sort((a, b) => (b.updatedAt || b.requestedAt).localeCompare(a.updatedAt || a.requestedAt))

  return (
    <>
      <PageHeader
        help="using"
        eyebrow="Find & organize"
        title="Reorder list"
        description="Anyone in the lab can add what's running out. Whoever orders it marks it ordered, then arrived."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus /> We need more…
          </Button>
        }
      />

      {reorder.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <ShoppingCart className="mx-auto size-8 text-muted-foreground/60" strokeWidth={1.5} />
          <p className="mt-3 font-heading text-lg font-medium">The list is empty</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">When something runs low, add it here, or use “We need more” on the item's page.</p>
        </div>
      ) : (
        <div className="grid gap-6">
          {GROUPS.map((g) => {
            let rows = sorted.filter((r) => r.status === g.status)
            const hidden = g.status === 'arrived' && !showOld ? rows.filter((r) => (r.updatedAt || r.requestedAt) < cutoff).length : 0
            if (hidden) rows = rows.filter((r) => (r.updatedAt || r.requestedAt) >= cutoff)
            return (
              <section key={g.status} aria-labelledby={`group-${g.status}`}>
                <h2 id={`group-${g.status}`} className="mb-2 flex items-center gap-2 font-heading text-[0.95rem] font-medium">
                  {g.title}
                  <span className="tabular rounded-full bg-muted px-2 text-xs font-normal text-muted-foreground">{rows.length}</span>
                </h2>
                {rows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{g.empty}</p>
                ) : (
                  <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {rows.map((r) => (
                      <Row key={r.id} r={r} />
                    ))}
                  </ul>
                )}
                {hidden > 0 && (
                  <Button variant="link" size="sm" className="mt-1 px-0" onClick={() => setShowOld(true)}>
                    Show {hidden} older
                  </Button>
                )}
              </section>
            )
          })}
        </div>
      )}

      <ReorderDialog open={adding} onOpenChange={setAdding} item={linked} />
    </>
  )
}

function Row({ r }: { r: ReorderRequest }) {
  const navigate = useNavigate()
  const mutate = useStore((s) => s.mutate)
  const item = useStore((s) => s.db.items.find((i) => i.id === r.itemId))
  const [busy, setBusy] = useState(false)
  const itemPath = item ? `${KIND_LABEL[item.kind].path}/${item.id}` : ''

  const move = async (status: ReorderStatus) => {
    setBusy(true)
    const ok = await mutate({ type: 'upsert', entity: 'reorder', record: { id: r.id, version: r.version, status } })
    setBusy(false)
    if (ok && status === 'arrived' && item) {
      toast.success(`${r.name} arrived`, { action: { label: 'Update the amount', onClick: () => navigate(`${itemPath}/edit`) }, duration: 8000 })
    }
  }

  const remove = async () => {
    if (!(await confirmAction(`Remove “${r.name}” from the reorder list?`))) return
    setBusy(true)
    await mutate({ type: 'delete', entity: 'reorder', id: r.id })
    setBusy(false)
  }

  const when = r.status === 'needed' ? r.requestedAt : r.updatedAt
  const who = r.status === 'needed' ? r.requestedBy : r.updatedBy
  return (
    <li className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3', r.status === 'arrived' && 'text-muted-foreground')}>
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {item ? (
            <Link to={itemPath} className="font-medium hover:text-brand-teal" dir="auto">
              {r.name}
            </Link>
          ) : (
            <span className="font-medium" dir="auto">
              {r.name}
            </span>
          )}
          {r.amount && <span className="text-sm">{r.amount}</span>}
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">
          {r.note && <span dir="auto">{r.note} · </span>}
          {r.status === 'needed' ? 'Asked by' : r.status === 'ordered' ? 'Ordered by' : 'Arrived, marked by'} {who || 'someone'}
          {when && `, ${ago(when)}`}
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        {r.status === 'needed' && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void move('ordered')}>
            <Truck /> Ordered
          </Button>
        )}
        {r.status === 'ordered' && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void move('arrived')}>
            <PackageCheck /> Arrived
          </Button>
        )}
        {r.status === 'arrived' && <Check className="size-4 text-brand-teal" aria-label="Arrived" />}
        <Button size="icon" variant="ghost" className="size-8" disabled={busy} aria-label={`Remove ${r.name}`} onClick={() => void remove()}>
          <X className="text-muted-foreground" />
        </Button>
      </div>
    </li>
  )
}
