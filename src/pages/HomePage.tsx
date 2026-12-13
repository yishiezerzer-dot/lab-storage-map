import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Check, ChevronRight, FlaskRound, Hexagon, Map, ShoppingCart, X } from 'lucide-react'
import { PageHeader } from '@/app/PageHeader'
import { Button } from '@/components/ui/button'
import { useStore } from '@/data/store'
import type { Item } from '@/data/types'
import { dashboard, gettingStarted } from '@/lib/dashboard'
import { ago, fmtAmount, KIND_LABEL, placesOf, todayISO } from '@/lib/items'
import { isOpen, KIND_TEXT, placeText, sortReports, STATUS_TEXT, URGENCY_TEXT } from '@/lib/reports'
import { cn } from '@/lib/utils'
import { ChangeLine, itemPath } from '@/pages/activity/ChangeLine'
import { CHECKLIST_KEY } from '@/pages/settings/GeneralCard'

const greeting = (h: number) => (h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')

const ACTIONS = [
  { to: '/reagents/new', icon: FlaskRound, title: 'Add a reagent', text: 'A bottle the lab bought or was given', tone: 'text-brand-teal bg-brand-teal/10' },
  { to: '/products/new', icon: Hexagon, title: 'Add a product', text: 'Something you made, with its structure', tone: 'text-brand-crimson bg-brand-crimson/10' },
  { to: '/map', icon: Map, title: 'Find it on the map', text: 'Walk through the lab in 3D', tone: 'text-brand-orange bg-brand-orange/10' },
  { to: '/reorder?new=1', icon: ShoppingCart, title: 'We need more…', text: 'Add something to the reorder list', tone: 'text-brand-maroon bg-brand-maroon/10' },
]

const SHOWN = 5

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
const fmtDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export function HomePage() {
  const [now] = useState(() => new Date())
  const db = useStore((s) => s.db)
  const activity = useStore((s) => s.activity)
  const user = useStore((s) => s.user)
  const oldMonths = useStore((s) => s.settings.oldMonths)
  const role = useStore((s) => s.role)
  const allReports = useStore((s) => s.reports)
  const reports = useMemo(() => sortReports(allReports.filter(isOpen)), [allReports])
  const d = useMemo(() => dashboard(db, activity, { today: todayISO(now), now: now.getTime(), uid: user?.uid ?? null, oldMonths }), [db, activity, user, now, oldMonths])
  const places = useMemo(() => placesOf(db), [db])
  const where = (i: Item) => places.get(i.sectionId)?.path ?? 'No location yet'
  const firstName = user?.name.split(' ')[0]

  return (
    <>
      <PageHeader
        help="getting-started"
        eyebrow={now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`${greeting(now.getHours())}${firstName ? `, ${firstName}` : ''}`}
        description={
          d.rooms === 0 && d.reagents + d.products === 0
            ? 'Nothing here yet. Set up the lab on the Map page, then add your first reagent.'
            : `${plural(d.reagents, 'reagent')} and ${plural(d.products, 'product')} in ${plural(d.storageUnits, 'cabinet, fridge or drawer unit', 'cabinets, fridges and drawer units')} across ${plural(d.rooms, 'room')}.`
        }
      />
      <div className="brand-band mb-6" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {ACTIONS.map((a) => (
          <Link key={a.to} to={a.to} className="group flex flex-col gap-2 rounded-xl border bg-card p-3 transition-colors hover:border-brand-teal/60 sm:p-4">
            <span className={`flex size-9 items-center justify-center rounded-lg ${a.tone}`}>
              <a.icon className="size-[1.1rem]" strokeWidth={1.75} />
            </span>
            <span className="font-heading text-sm leading-snug font-medium sm:text-base">{a.title}</span>
            <span className="hidden text-xs text-muted-foreground sm:block">{a.text}</span>
          </Link>
        ))}
      </div>

      <Checklist signedIn={!!user} />

      <div data-tour="home-cards" className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Low stock" count={d.lowStock.length} empty="Nothing is below its minimum amount." more={d.lowStock.length > SHOWN && <ListLinks query="low=1" />}>
          {d.lowStock.slice(0, SHOWN).map((i) => (
            <ItemLine key={i.id} item={i} sub={where(i)} value={<span className="text-amber-700 dark:text-amber-300">{fmtAmount(i.quantity, i.unit)}</span>} valueSub={`min ${fmtAmount(i.minQuantity, i.unit)}`} />
          ))}
        </Card>

        <Card title="Getting old" count={d.gettingOld.length} empty={`Nothing past its expiry date or opened more than ${oldMonths} months ago.`} more={d.gettingOld.length > SHOWN && <span>and {d.gettingOld.length - SHOWN} more</span>}>
          {d.gettingOld.slice(0, SHOWN).map(({ item, why }) => (
            <ItemLine
              key={item.id}
              item={item}
              sub={why === 'expired' ? `Expired ${fmtDate(item.expiresAt)}` : `Opened ${fmtDate(item.openedAt)}`}
              value={why === 'expired' ? <span className="text-brand-crimson">Expired</span> : <span className="text-muted-foreground">Old</span>}
            />
          ))}
        </Card>

        {role && (
          <Card
            title="Open problems"
            count={reports.length}
            empty="Nothing reported. If something is broken or missing, use Report a problem."
            action={
              <Link to="/reports" className="text-xs font-medium text-brand-teal hover:underline">
                See reports
              </Link>
            }
            more={reports.length > SHOWN && <span>and {reports.length - SHOWN} more</span>}
          >
            {reports.slice(0, SHOWN).map((r) => (
              <li key={r.id}>
                <Link to="/reports" className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/60">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" dir="auto">
                      {r.text}
                    </p>
                    <p className="truncate text-xs text-muted-foreground" dir="auto">
                      {r.kind === 'app' ? 'In the app' : placeText(db, r) || KIND_TEXT[r.kind]} · {ago(r.reportedAt)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-xs',
                      r.urgency === 'urgent' ? 'bg-brand-crimson/10 text-brand-crimson' : r.status === 'working' ? 'bg-brand-teal/10 text-brand-teal' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {r.status === 'working' ? STATUS_TEXT.working : URGENCY_TEXT[r.urgency]}
                  </span>
                </Link>
              </li>
            ))}
          </Card>
        )}

        <Card
          title="Reorder list"
          count={d.reorder.length}
          empty="Nobody is waiting for anything."
          action={
            <Link to="/reorder" className="text-xs font-medium text-brand-teal hover:underline">
              Open the list
            </Link>
          }
          more={d.reorder.length > SHOWN && <span>and {d.reorder.length - SHOWN} more</span>}
        >
          {d.reorder.slice(0, SHOWN).map((r) => (
            <li key={r.id}>
              <Link to="/reorder" className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/60">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" dir="auto">
                    {r.name}
                    {r.amount && <span className="font-normal text-muted-foreground"> · {r.amount}</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {r.requestedBy} · {ago(r.requestedAt)}
                  </p>
                </div>
                <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs', r.status === 'needed' ? 'bg-brand-crimson/10 text-brand-crimson' : 'bg-brand-teal/10 text-brand-teal')}>
                  {r.status === 'needed' ? 'Needed' : 'Ordered'}
                </span>
              </Link>
            </li>
          ))}
        </Card>

        <Card title="Recent changes" className="md:col-span-2" empty="No changes yet. Everything people add, move, use or edit shows up here.">
          {d.recent.map((a) => (
            <ChangeLine key={a.id} entry={a} item={db.items.find((i) => i.id === a.entityId)} />
          ))}
        </Card>

        <LabActivity members={d.labActivity} />

        <Card title="New this week" count={d.newThisWeek.length} empty="Nothing added in the last 7 days." more={d.newThisWeek.length > SHOWN && <span>and {d.newThisWeek.length - SHOWN} more</span>}>
          {d.newThisWeek.slice(0, SHOWN).map((i) => (
            <ItemLine key={i.id} item={i} sub={`${i.createdBy || 'Someone'} · ${ago(i.createdAt)}`} value={<span className="text-muted-foreground">{KIND_LABEL[i.kind].one}</span>} />
          ))}
        </Card>

        <Card title="No location yet" count={d.noLocation.length} empty="Every item has a shelf or drawer." more={d.noLocation.length > SHOWN && <ListLinks query="place=none" />}>
          {d.noLocation.slice(0, SHOWN).map((i) => (
            <ItemLine key={i.id} item={i} sub={i.category || KIND_LABEL[i.kind].one} value={<span className="text-muted-foreground">{fmtAmount(i.quantity, i.unit)}</span>} />
          ))}
        </Card>

        {user && (
          <Card title="My items" count={d.mine.length} empty="Items you make private are seen only by you, and listed here." more={d.mine.length > SHOWN && <ListLinks query="visibility=private" />}>
            {d.mine.slice(0, SHOWN).map((i) => (
              <ItemLine key={i.id} item={i} sub={where(i)} value={<span className="text-muted-foreground">{fmtAmount(i.quantity, i.unit)}</span>} />
            ))}
          </Card>
        )}
      </div>
    </>
  )
}

function Card({ title, count, empty, action, more, className, children }: { title: string; count?: number; empty: string; action?: ReactNode; more?: ReactNode; className?: string; children: ReactNode[] }) {
  return (
    <section className={cn('flex flex-col rounded-xl border bg-card p-4', className)} aria-label={title}>
      <header className="mb-2 flex items-baseline gap-2 px-2">
        <h2 className="font-heading text-[0.95rem] font-medium">{title}</h2>
        {!!count && <span className="tabular rounded-full bg-muted px-2 text-xs text-muted-foreground">{count}</span>}
        <span className="ml-auto">{action}</span>
      </header>
      {children.length ? <ul className="grid grid-cols-1 gap-0.5">{children}</ul> : <p className="px-2 py-3 text-sm text-muted-foreground">{empty}</p>}
      {more && <p className="mt-auto px-2 pt-2 text-xs text-muted-foreground">{more}</p>}
    </section>
  )
}

function ItemLine({ item, sub, value, valueSub }: { item: Item; sub: string; value: ReactNode; valueSub?: string }) {
  return (
    <li>
      <Link to={itemPath(item)} className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/60">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" dir="auto">
            {item.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">{sub}</p>
        </div>
        <div className="tabular shrink-0 text-right text-sm">
          {value}
          {valueSub && <div className="text-[0.7rem] text-muted-foreground">{valueSub}</div>}
        </div>
      </Link>
    </li>
  )
}

/** "Show all in Reagents · Products" with a list filter already set. */
function ListLinks({ query }: { query: string }) {
  return (
    <>
      Show all in{' '}
      <Link to={`/reagents?${query}`} className="font-medium text-brand-teal hover:underline">
        Reagents
      </Link>
      {' · '}
      <Link to={`/products?${query}`} className="font-medium text-brand-teal hover:underline">
        Products
      </Link>
    </>
  )
}

/** Changes per person over the last 30 days: one teal bar each, the number written beside it. */
function LabActivity({ members }: { members: { uid: string; who: string; changes: number }[] }) {
  const max = Math.max(1, ...members.map((m) => m.changes))
  const total = members.reduce((n, m) => n + m.changes, 0)
  return (
    <section className="flex flex-col rounded-xl border bg-card p-4" aria-label="Lab activity">
      <header className="mb-1 px-2">
        <h2 className="font-heading text-[0.95rem] font-medium">Lab activity</h2>
        <p className="text-xs text-muted-foreground">{total ? `${plural(total, 'change')} by ${plural(members.length, 'person', 'people')} in the last 30 days` : 'Changes per person, last 30 days'}</p>
      </header>
      {members.length ? (
        <table className="mt-2 w-full text-sm">
          <caption className="sr-only">Changes per person in the last 30 days</caption>
          <tbody>
            {members.slice(0, 8).map((m) => (
              <tr key={m.uid} title={`${m.who}: ${plural(m.changes, 'change')}`} className="hover:bg-muted/60">
                <th scope="row" className="max-w-28 truncate py-1.5 pr-3 pl-2 text-left font-normal" dir="auto">
                  {m.who}
                </th>
                <td className="w-full py-1.5">
                  <div className="h-2.5 rounded-r-[4px] bg-brand-teal" style={{ width: `${Math.max(3, (m.changes / max) * 100)}%` }} />
                </td>
                <td className="tabular py-1.5 pr-2 pl-3 text-right text-muted-foreground">{m.changes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="px-2 py-3 text-sm text-muted-foreground">No changes in the last 30 days.</p>
      )}
    </section>
  )
}

function Checklist({ signedIn }: { signedIn: boolean }) {
  const db = useStore((s) => s.db)
  const [hidden, setHidden] = useState(() => localStorage.getItem(CHECKLIST_KEY) === '1')
  if (hidden) return null
  const steps = gettingStarted(db, signedIn)
  const done = steps.filter((s) => s.done).length
  const hide = () => {
    localStorage.setItem(CHECKLIST_KEY, '1')
    setHidden(true)
  }
  return (
    <section className="mt-6 rounded-xl border bg-card p-4 md:p-5" aria-label="Getting started">
      <header className="mb-3 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-heading font-medium">Getting started</h2>
          <p className="text-xs text-muted-foreground">{done === steps.length ? 'All done. You can hide this now.' : `${done} of ${steps.length} done`}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={hide}>
          <X /> Hide
        </Button>
      </header>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="Steps done">
        <div className="h-full rounded-full bg-brand-teal transition-[width]" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((s) => {
          const body = (
            <>
              <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border', s.done ? 'border-brand-teal bg-brand-teal text-white' : 'border-muted-foreground/40')}>
                {s.done && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className={cn('min-w-0 flex-1', s.done && 'text-muted-foreground line-through decoration-muted-foreground/50')}>{s.label}</span>
              {!s.done && s.to && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
            </>
          )
          return (
            <li key={s.id}>
              {!s.done && s.to ? (
                <Link to={s.to} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60">
                  {body}
                </Link>
              ) : (
                <div className="flex items-center gap-2.5 px-2 py-1.5 text-sm">{body}</div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
