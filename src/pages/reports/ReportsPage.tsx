// Problem reports: open ones (most urgent first) and the history of fixed ones. Members only.
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { CheckCheck, CircleCheck, Hand, MapPin, Megaphone, RotateCcw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/app/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useStore } from '@/data/store'
import type { Report, ReportStatus } from '@/data/types'
import { ago, KIND_LABEL } from '@/lib/items'
import { deleteReport, isOpen, KIND_TEXT, placeParts, placeText, saveReport, sortReports, STATUS_TEXT, URGENCY_TEXT, withStatus } from '@/lib/reports'
import { cn } from '@/lib/utils'
import { confirmAction } from '@/ui/confirm'
import { KIND_ICON, startReport } from './ReportDialog'

export function ReportsPage() {
  const reports = useStore((s) => s.reports)
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const roleKnown = useStore((s) => s.roleKnown)
  const [tab, setTab] = useState<'open' | 'fixed'>('open')
  const open = sortReports(reports.filter(isOpen))
  const fixed = sortReports(reports.filter((r) => !isOpen(r)))
  const shown = tab === 'open' ? open : fixed

  const header = (
    <PageHeader
      eyebrow="Find & organize"
      title="Problem reports"
      description="Something broken, spilled, missing or misbehaving? Report it here with where it is. Whoever takes care of it marks it in progress, then fixed."
      actions={
        <Button onClick={() => startReport()}>
          <Megaphone /> Report a problem
        </Button>
      }
    />
  )

  if (!user || (roleKnown && !role)) {
    return (
      <>
        {header}
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {user ? "Reports are for lab members. Ask an admin to add you to the members list." : 'Reports are for lab members. Sign in to see them and to report a problem.'}
        </div>
      </>
    )
  }

  return (
    <>
      {header}
      <div className="mb-4 inline-flex rounded-lg border bg-card p-0.5" role="tablist" aria-label="Which reports">
        {(
          [
            ['open', `Open`, open.length],
            ['fixed', 'Fixed', fixed.length],
          ] as const
        ).map(([key, label, n]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn('flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm', tab === key ? 'bg-brand-teal text-white' : 'text-muted-foreground hover:text-foreground')}
          >
            {label}
            <span className={cn('tabular rounded-full px-1.5 text-xs', tab === key ? 'bg-white/20' : 'bg-muted')}>{n}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <CircleCheck className="mx-auto size-8 text-muted-foreground/60" strokeWidth={1.5} />
          <p className="mt-3 font-heading text-lg font-medium">{tab === 'open' ? 'No open problems' : 'Nothing fixed yet'}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            {tab === 'open' ? 'When something needs fixing, report it with “Report a problem”, here, on a cabinet on the map, or on an item’s page.' : 'Fixed reports stay here, with who fixed them and how.'}
          </p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {shown.map((r) => (
            <ReportCard key={r.id} r={r} />
          ))}
        </ul>
      )}
    </>
  )
}

export function ReportCard({ r, compact = false }: { r: Report; compact?: boolean }) {
  const navigate = useNavigate()
  const db = useStore((s) => s.db)
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const [busy, setBusy] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [note, setNote] = useState('')
  const [bigPhoto, setBigPhoto] = useState(false)
  const Icon = KIND_ICON[r.kind]
  const item = db.items.find((i) => i.id === r.itemId)
  const where = placeText(db, r)
  const { unit, section } = placeParts(db, r)
  const mayDelete = !!user && (user.uid === r.reportedByUid || role === 'admin')

  const move = async (status: ReportStatus, fixNote = '') => {
    if (!user) return
    setBusy(true)
    try {
      await saveReport(withStatus(r, status, user.name, fixNote))
      if (status === 'fixed') {
        setFixing(false)
        toast.success('Marked fixed. Thank you!')
      }
    } catch (e) {
      toast.error(`Couldn't save: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!(await confirmAction('Delete this report? It disappears for everyone.'))) return
    try {
      await deleteReport(r.id)
    } catch (e) {
      toast.error(`Couldn't delete: ${(e as Error).message}`)
    }
  }
  const showOnMap = () => {
    if (!unit) return
    useStore.getState().select(unit.id, section?.id ?? null, true)
    navigate('/map')
  }

  return (
    <li
      className={cn(
        'relative overflow-hidden rounded-xl border bg-card py-3.5 pr-4 pl-5',
        r.status !== 'fixed' && r.urgency === 'urgent' && 'border-brand-crimson/40',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-0 left-0 w-1',
          r.status === 'fixed' ? 'bg-muted-foreground/25' : r.urgency === 'urgent' ? 'bg-brand-crimson' : r.urgency === 'soon' ? 'bg-brand-amber' : 'bg-brand-teal/50',
        )}
      />
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-foreground/80">
              <Icon className="size-3.5" strokeWidth={1.75} /> {KIND_TEXT[r.kind]}
            </span>
            {r.status !== 'fixed' && (
              <Badge variant={r.urgency === 'urgent' ? 'destructive' : 'secondary'} className="h-5 px-1.5 text-[0.68rem]">
                {URGENCY_TEXT[r.urgency]}
              </Badge>
            )}
            {r.status === 'working' && (
              <Badge variant="outline" className="h-5 border-brand-teal/50 px-1.5 text-[0.68rem] text-brand-teal">
                {STATUS_TEXT.working}: {r.takenBy}
              </Badge>
            )}
          </div>

          <p className={cn('mt-1.5 text-[0.95rem] whitespace-pre-line', r.status === 'fixed' && 'text-muted-foreground', compact && 'line-clamp-2')} dir="auto">
            {r.text}
          </p>

          {(where || r.kind === 'app') && (
            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
              {r.kind === 'app' ? (
                <span>
                  <MapPin className="mr-1 inline size-3.5 -translate-y-px" />
                  In the app, on <span className="font-mono text-xs">{r.page || '/'}</span>
                  {r.device && ` · ${r.device}`}
                </span>
              ) : (
                <span dir="auto">
                  <MapPin className="mr-1 inline size-3.5 -translate-y-px" />
                  {where}
                </span>
              )}
              {unit && !compact && (
                <Button variant="link" size="sm" className="h-auto px-0 text-brand-teal" onClick={showOnMap}>
                  Show on map
                </Button>
              )}
            </div>
          )}
          {item && (
            <div className="mt-0.5 text-sm">
              About{' '}
              <Link to={`${KIND_LABEL[item.kind].path}/${item.id}`} className="font-medium text-brand-teal hover:underline" dir="auto">
                {item.name}
              </Link>
            </div>
          )}

          <p className="mt-2 text-xs text-muted-foreground">
            Reported by {r.reportedBy || 'someone'}, {ago(r.reportedAt)}
            {r.status === 'fixed' && (
              <>
                {' · '}
                <span className="text-foreground/80">
                  Fixed by {r.fixedBy}, {ago(r.fixedAt)}
                  {r.fixNote && <>: “{r.fixNote}”</>}
                </span>
              </>
            )}
          </p>

          {fixing ? (
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void move('fixed', note)
              }}
            >
              <Input autoFocus className="h-8 min-w-56 flex-1 text-sm" placeholder="What was done? (optional)" value={note} onChange={(e) => setNote(e.target.value)} dir="auto" />
              <Button size="sm" type="submit" disabled={busy}>
                <CheckCheck /> Mark fixed
              </Button>
              <Button size="sm" type="button" variant="ghost" onClick={() => setFixing(false)}>
                Cancel
              </Button>
            </form>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {r.status === 'open' && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void move('working')}>
                  <Hand /> I'm on it
                </Button>
              )}
              {r.status !== 'fixed' && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => setFixing(true)}>
                  <CheckCheck /> Fixed
                </Button>
              )}
              {r.status === 'fixed' && !compact && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void move('open')}>
                  <RotateCcw /> Reopen
                </Button>
              )}
              {mayDelete && !compact && (
                <Button size="icon" variant="ghost" className="ml-auto size-8" aria-label="Delete the report" onClick={() => void remove()}>
                  <Trash2 className="text-muted-foreground" />
                </Button>
              )}
            </div>
          )}
        </div>

        {r.photo && (
          <button type="button" onClick={() => setBigPhoto(true)} className="shrink-0 self-start" aria-label="Show the photo larger">
            <img src={r.photo} alt="" className={cn('rounded-lg border bg-muted object-cover', compact ? 'size-14' : 'size-20 sm:size-24')} />
          </button>
        )}
      </div>

      {r.photo && (
        <Dialog open={bigPhoto} onOpenChange={setBigPhoto}>
          <DialogContent className="w-auto max-w-[94vw] p-2 sm:max-w-3xl">
            <DialogTitle className="sr-only">The report’s photo</DialogTitle>
            <img src={r.photo} alt="The report’s photo" className="max-h-[85dvh] w-full rounded-md object-contain" />
          </DialogContent>
        </Dialog>
      )}
    </li>
  )
}
