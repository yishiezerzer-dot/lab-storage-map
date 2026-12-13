import { useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { format } from 'date-fns'
import { ExternalLink, Lock, LockOpen, MapPin, Minus, Megaphone, MoreHorizontal, Pencil, ShoppingCart, Trash2, TriangleAlert, Users } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/app/PageHeader'
import { View3DButton } from '@/components/chem/Molecule3DDialog'
import { StructureSvg, useAnalysis } from '@/components/chem/StructureImage'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { useStore } from '@/data/store'
import type { ActivityEntry, Item, ItemKind } from '@/data/types'
import { ago, fmtAmount, isExpired, isLow, isOld, KIND_LABEL, placesOf, todayISO} from '@/lib/items'
import { setPhoto, usePhoto } from '@/lib/photos'
import { cn } from '@/lib/utils'
import { confirmAction } from '@/ui/confirm'
import { toNum } from '@/ui/fields'
import { ReorderDialog } from '../reorder/ReorderDialog'
import { startReport } from '../reports/ReportDialog'
import { NotFound } from './ItemFormPage'
import { ItemBadges } from './parts'

/** How many months after opening an item counts as "getting old" (a setting in step 8). */

export function ItemDetailPage({ kind }: { kind: ItemKind }) {
  const { id } = useParams()
  const item = useStore((s) => s.db.items.find((i) => i.id === id))
  const status = useStore((s) => s.status)
  if (!item) return status === 'loading' ? <p className="text-sm text-muted-foreground">Loading…</p> : <NotFound path={KIND_LABEL[kind].path} what={KIND_LABEL[kind].one} />
  // A product opened under /reagents (or the other way round) goes to its own address.
  if (item.kind !== kind) return <Navigate to={`${KIND_LABEL[item.kind].path}/${item.id}`} replace />
  return <ItemDetail item={item} />
}

function ItemDetail({ item }: { item: Item }) {
  const navigate = useNavigate()
  const db = useStore((s) => s.db)
  const user = useStore((s) => s.user)
  const mutate = useStore((s) => s.mutate)
  const activity = useStore((s) => s.activity)
  const [using, setUsing] = useState(false)
  const [reordering, setReordering] = useState(false)
  const label = KIND_LABEL[item.kind]
  const place = useMemo(() => placesOf(db).get(item.sectionId), [db, item.sectionId])
  const history = activity.filter((a) => a.entity === 'items' && a.entityId === item.id)
  const today = todayISO()
  const isOwner = !!user && user.uid === item.owner
  const { photo } = usePhoto(item.id)

  const showOnMap = () => {
    if (!place) return
    useStore.getState().select(place.unit.id, place.section.id, true)
    navigate('/map')
  }

  const remove = async () => {
    if (!(await confirmAction(`Delete “${item.name}”? It disappears for everyone.`))) return
    if (await mutate({ type: 'delete', entity: 'items', id: item.id })) {
      toast.success(`Deleted ${item.name}`)
      if (photo) void setPhoto(item, null).catch(() => undefined)
      navigate(label.path, { replace: true })
    }
  }

  const setPrivate = async (value: boolean) => {
    const ok = await mutate({ type: 'upsert', entity: 'items', record: { id: item.id, version: item.version, private: value } })
    if (!ok) return
    toast.success(value ? 'Now private: only you see it.' : 'Shared with the lab: everyone sees it.')
    // The photo goes private (or public) with the item.
    if (photo) await setPhoto({ ...item, private: value }, photo).catch((e: Error) => toast.error(`The photo's privacy wasn't changed: ${e.message}`))
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <Link to={label.path} className="hover:underline">
            {label.many}
            {item.category ? ` · ${item.category}` : ''}
          </Link>
        }
        title={item.name || 'Unnamed'}
        description={item.synonyms.length > 0 ? `Also: ${item.synonyms.join('; ')}` : undefined}
        actions={
          <>
            <Button onClick={() => setUsing(true)}>
              <Minus /> Used some
            </Button>
            <Button variant="outline" asChild>
              <Link to={`${label.path}/${item.id}/edit`}>
                <Pencil /> Edit
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={() => setReordering(true)}>
                  <ShoppingCart /> Add to the reorder list
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => startReport({ itemId: item.id })}>
                  <Megaphone /> Report a problem
                </DropdownMenuItem>
                {(isOwner || (!!user && !item.owner)) &&
                  (item.private ? (
                    <DropdownMenuItem onSelect={() => void setPrivate(false)}>
                      <LockOpen /> Share with the lab
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem onSelect={() => void setPrivate(true)}>
                      <Lock /> Make private
                    </DropdownMenuItem>
                  ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      <ItemBadges item={item} today={today} className="-mt-2 mb-5" />

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-4">
          <Card>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-xs text-muted-foreground">Amount</div>
                <div className={cn('font-heading tabular text-3xl font-medium', isLow(item) && 'text-amber-700 dark:text-amber-300')}>{fmtAmount(item.quantity, item.unit)}</div>
                {item.minQuantity > 0 && <div className="mt-0.5 text-xs text-muted-foreground">Warns below {fmtAmount(item.minQuantity, item.unit)}</div>}
              </div>
              {isLow(item) && (
                <Button variant="outline" size="sm" onClick={() => setReordering(true)}>
                  <ShoppingCart /> We need more
                </Button>
              )}
            </div>
            <Warnings item={item} today={today} />
          </Card>

          {item.smiles && <StructureCard item={item} />}

          <Card title="Details">
            <Facts item={item} />
          </Card>

          {(item.notes || item.links.length > 0) && (
            <Card title="Notes and links">
              {item.notes && (
                <p className="text-sm whitespace-pre-wrap" dir="auto">
                  {item.notes}
                </p>
              )}
              {item.links.length > 0 && (
                <ul className={cn('grid gap-1.5', item.notes && 'mt-3')}>
                  {item.links.map((l, i) => (
                    <li key={i}>
                      <a href={l.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 text-sm text-brand-teal hover:underline">
                        <ExternalLink className="size-3.5" /> {l.label || l.url}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>

        <div className="grid content-start gap-4">
          {photo && (
            <img src={photo} alt={`Photo of ${item.name}`} className="aspect-[4/3] w-full rounded-xl border bg-card object-cover" />
          )}
          <Card title="Where it is">
            {place ? (
              <>
                <ol className="grid gap-0.5 text-sm">
                  <li className="text-muted-foreground">{place.room.name}</li>
                  <li>{place.unit.name}</li>
                  <li className="font-medium">{place.section.label}</li>
                </ol>
                <Button variant="outline" size="sm" className="mt-3" onClick={showOnMap}>
                  <MapPin /> Show on map
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                No location yet.{' '}
                <Link to={`${label.path}/${item.id}/edit`} className="text-brand-teal hover:underline">
                  Pick one
                </Link>
              </p>
            )}
          </Card>

          <Card title="Who has it">
            <p className="flex items-center gap-2 text-sm">
              {item.private ? <Lock className="size-4 text-brand-maroon" /> : <Users className="size-4 text-brand-teal" />}
              {item.private ? `Private to ${isOwner ? 'you' : item.ownerName || 'its owner'}` : 'A lab item'}
            </p>
            {!item.private && item.ownerName && <p className="mt-1 text-xs text-muted-foreground">Added by {item.ownerName}</p>}
          </Card>

          <Card title="History">
            <History entries={history} item={item} />
          </Card>
        </div>
      </div>

      <UseDialog item={item} open={using} onOpenChange={setUsing} onLow={() => setReordering(true)} />
      <ReorderDialog open={reordering} onOpenChange={setReordering} item={item} />
    </>
  )
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4 md:p-5">
      {title && <h2 className="mb-3 font-heading text-[0.95rem] font-medium">{title}</h2>}
      {children}
    </section>
  )
}

function StructureCard({ item }: { item: Item }) {
  const { analysis, loading } = useAnalysis(item.smiles)
  return (
    <Card>
      <div className="flex flex-col gap-4 sm:flex-row">
        {loading ? (
          <div className="h-44 w-full animate-pulse rounded-lg bg-muted/60 sm:w-64" />
        ) : (
          <StructureSvg svg={analysis?.svg} label={`Structure of ${item.name}`} empty="unreadable structure" className="h-44 w-full shrink-0 sm:w-64" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
          {analysis && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-muted-foreground">Formula</dt>
              <dd>{analysis.formula}</dd>
              <dt className="text-muted-foreground">MW</dt>
              <dd className="tabular">{analysis.mw.toFixed(2)} g/mol</dd>
              {analysis.categories.length > 0 && (
                <>
                  <dt className="text-muted-foreground">Fits</dt>
                  <dd>{analysis.categories.join(', ')}</dd>
                </>
              )}
            </dl>
          )}
          <p className="font-mono text-[0.7rem] break-all text-muted-foreground">{item.smiles}</p>
          <div className="mt-auto">
            <View3DButton structure={item.molfile || item.smiles} name={item.name} />
          </div>
        </div>
      </div>
    </Card>
  )
}

function Warnings({ item, today }: { item: Item; today: string }) {
  const months = useStore((s) => s.settings.oldMonths)
  const lines: string[] = []
  if (isExpired(item, today)) lines.push(`Expired on ${fmtDate(item.expiresAt)}.`)
  else if (isOld(item, months, today)) lines.push(`Opened on ${fmtDate(item.openedAt)}, more than ${months} months ago.`)
  if (!lines.length) return null
  return (
    <div className="mt-3 flex items-start gap-2 rounded-md bg-brand-crimson/5 px-3 py-2 text-sm text-brand-crimson">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {lines.join(' ')}
    </div>
  )
}

const fmtDate = (iso: string) => (iso ? format(new Date(iso + (iso.length === 10 ? 'T00:00:00' : '')), 'd MMM yyyy') : '')

function Facts({ item }: { item: Item }) {
  const rows: [string, ReactNode][] = [
    ['CAS', item.cas && <span className="font-mono">{item.cas}</span>],
    ['Code', item.code],
    ['Category', item.category],
    ['Supplier', [item.supplier, item.catalogNo].filter(Boolean).join(' · ')],
    [item.kind === 'reagent' ? 'Lot' : 'Batch', item.lot],
    ['Purity', item.purity],
    ['Hazard', item.hazard],
    ['Container', item.containerSize],
    [item.kind === 'reagent' ? 'Received' : 'Made on', fmtDate(item.receivedAt)],
    ['Opened', fmtDate(item.openedAt)],
    ['Expires', fmtDate(item.expiresAt)],
    ['Project', item.project],
    ['Tags', item.tags.join(', ')],
    [
      'PubChem',
      item.pubchemCid && (
        <a href={`https://pubchem.ncbi.nlm.nih.gov/compound/${encodeURIComponent(item.pubchemCid)}`} target="_blank" rel="noreferrer noopener" className="text-brand-teal hover:underline">
          CID {item.pubchemCid}
        </a>
      ),
    ],
  ]
  const shown = rows.filter(([, v]) => v)
  if (!shown.length) return <p className="text-sm text-muted-foreground">No details yet.</p>
  return (
    <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
      {shown.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

const VERB: Record<ActivityEntry['action'], string> = {
  create: 'added it',
  update: 'edited it',
  move: 'moved it',
  use: 'used some',
  adjust: 'changed the amount',
  delete: 'deleted it',
  loadStarter: 'loaded the examples',
}

function History({ entries, item }: { entries: ActivityEntry[]; item: Item }) {
  if (!entries.length) {
    return (
      <p className="text-sm text-muted-foreground">
        {item.createdBy === 'starter' ? 'An example item from the starter layout.' : 'No recent changes.'}
      </p>
    )
  }
  return (
    <ol className="grid gap-2.5">
      {entries.slice(0, 15).map((a) => (
        <li key={a.id} className="grid text-sm">
          <span>
            <span className="font-medium">{a.who || 'Someone'}</span> {VERB[a.action]}
            {a.details && <span className="text-muted-foreground">: {a.details}</span>}
          </span>
          <time dateTime={a.at} title={new Date(a.at).toLocaleString()} className="text-xs text-muted-foreground">
            {ago(a.at)}
          </time>
        </li>
      ))}
    </ol>
  )
}

function UseDialog({ item, open, onOpenChange, onLow }: { item: Item; open: boolean; onOpenChange: (o: boolean) => void; onLow: () => void }) {
  const mutate = useStore((s) => s.mutate)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const n = toNum(amount, 0)

  const submit = async () => {
    if (!(n > 0)) return
    setBusy(true)
    const ok = await mutate({ type: 'use', id: item.id, amount: n })
    setBusy(false)
    if (!ok) return
    onOpenChange(false)
    setAmount('')
    const after = useStore.getState().db.items.find((i) => i.id === item.id)
    const left = after ? fmtAmount(after.quantity, after.unit) : ''
    if (after && isLow(after)) {
      toast.warning(`${item.name} is running low (${left} left)`, { action: { label: 'We need more', onClick: onLow }, duration: 8000 })
    } else {
      toast.success(`Used ${fmtAmount(n, item.unit)} of ${item.name}. ${left} left.`)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <DialogHeader>
            <DialogTitle>Used some {item.name}</DialogTitle>
            <DialogDescription>
              There {item.quantity === 1 ? 'is' : 'are'} {fmtAmount(item.quantity, item.unit)}. The change shows in the lab's activity.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <Input autoFocus inputMode="decimal" aria-label="How much you used" placeholder="How much" value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular" />
            <span className="shrink-0 text-sm text-muted-foreground">{item.unit}</span>
          </div>
          {n > item.quantity && <p className="text-xs text-amber-700 dark:text-amber-300">That is more than there is; the amount will go to 0.</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !(n > 0)}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
