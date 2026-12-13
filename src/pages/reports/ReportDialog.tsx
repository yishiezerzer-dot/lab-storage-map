// "Report a problem": where it is, what is wrong, how urgent, an optional photo. Opened from anywhere
// (sidebar, a cabinet on the map, an item's page) with the place filled in from where it was opened.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { AppWindow, Brush, CircleHelp, Map as MapIcon, PackageSearch, Tag, TriangleAlert, Wrench, X, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useUi } from '@/app/ui-store'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useStore } from '@/data/store'
import type { Report, ReportKind, Snapshot } from '@/data/types'
import { MapPickerDialog } from '@/map/MapPickerDialog'
import { deviceText, draftReport, REPORT_KINDS, saveReport, URGENCY } from '@/lib/reports'
import { cn } from '@/lib/utils'
import { FormField } from '../items/parts'
import { PhotoField } from '../items/PhotoField'

export const KIND_ICON: Record<ReportKind, LucideIcon> = {
  equipment: Wrench,
  safety: TriangleAlert,
  missing: PackageSearch,
  misplaced: Tag,
  cleaning: Brush,
  app: AppWindow,
  other: CircleHelp,
}

/** Opens the report dialog, if the person is a signed-in lab member. */
export function startReport(fields: Partial<Report> = {}) {
  const { user, role, roleKnown, openSignIn, showToast } = useStore.getState()
  if (!user) return openSignIn()
  if (roleKnown && !role) return showToast("You're signed in, but not on the lab's members list yet. Ask an admin to add you.", 'error')
  useUi.getState().setReport({ page: window.location.hash.replace(/^#/, '') || '/', ...fields })
}

export function ReportHost() {
  const report = useUi((s) => s.report)
  const setReport = useUi((s) => s.setReport)
  return (
    <Dialog open={!!report} onOpenChange={(o) => !o && setReport(null)}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        {/* Mounted only while open, so each report starts fresh. */}
        {report && <ReportForm start={report} onDone={() => setReport(null)} />}
      </DialogContent>
    </Dialog>
  )
}

const NONE = '__none'
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true })

function ReportForm({ start, onDone }: { start: Partial<Report>; onDone: () => void }) {
  const navigate = useNavigate()
  const db = useStore((s) => s.db)
  const item = db.items.find((i) => i.id === start.itemId)
  // An item's report starts at the item's shelf.
  const itemSection = item && db.sections.find((s) => s.id === item.sectionId)
  const [r, setR] = useState<Report>(() =>
    draftReport({
      ...(item ? { kind: 'missing', sectionId: itemSection?.id ?? '', unitId: itemSection?.unitId ?? '' } : {}),
      ...start,
    }),
  )
  const set = (patch: Partial<Report>) => setR((cur) => ({ ...cur, ...patch }))
  const [busy, setBusy] = useState(false)
  const app = r.kind === 'app'
  const where = useWhere(db, r)
  const ready = r.text.trim() !== '' && (app || where.roomId !== '')

  const send = async () => {
    setBusy(true)
    try {
      const now = new Date().toISOString()
      const report: Report = {
        ...r,
        text: r.text.trim(),
        spot: r.spot.trim(),
        // The room is stored too, so the report still says where after a cabinet is removed.
        roomId: app ? '' : where.roomId,
        unitId: app ? '' : r.unitId,
        sectionId: app ? '' : r.sectionId,
        page: app ? r.page : '',
        device: app ? deviceText() : '',
        reportedAt: now,
        updatedAt: now,
      }
      await saveReport(report)
      onDone()
      toast.success('Thanks, your report is in', { action: { label: 'See reports', onClick: () => navigate('/reports') } })
    } catch (e) {
      toast.error(`Couldn't send the report: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) void send()
      }}
      className="grid gap-5"
    >
      <DialogHeader>
        <DialogTitle>Report a problem</DialogTitle>
        <DialogDescription>Lab members see it on the Reports page, and whoever fixes it marks it done.</DialogDescription>
      </DialogHeader>

      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-xs font-medium text-foreground/80">What kind of problem?</legend>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" role="radiogroup" aria-label="Kind of problem">
          {REPORT_KINDS.map((k) => {
            const Icon = KIND_ICON[k.value]
            const on = r.kind === k.value
            return (
              <button
                key={k.value}
                type="button"
                role="radio"
                aria-checked={on}
                title={k.hint}
                onClick={() => set({ kind: k.value, ...(k.value === 'safety' ? { urgency: 'urgent' } : {}) })}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[0.8rem] leading-tight transition-colors',
                  on ? 'border-brand-teal bg-brand-teal/10 font-medium text-brand-teal' : 'hover:bg-muted',
                )}
              >
                <Icon className="size-4 shrink-0" strokeWidth={1.75} />
                {k.label}
              </button>
            )
          })}
        </div>
      </fieldset>

      {app ? (
        <div className="rounded-lg bg-muted px-3 py-2.5 text-xs text-muted-foreground">
          The report includes the page you were on (<span className="font-mono">{r.page || '/'}</span>) and your browser ({deviceText()}), to help find the
          problem.
        </div>
      ) : (
        <WherePicker db={db} r={r} where={where} set={set} />
      )}

      {item && (
        <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
          <span className="min-w-0 truncate">
            About <span className="font-medium" dir="auto">{item.name}</span>
          </span>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Not about this item" onClick={() => set({ itemId: '' })}>
            <X />
          </Button>
        </div>
      )}

      <FormField label="What's wrong?" htmlFor="rep-text">
        <Textarea
          id="rep-text"
          required
          rows={4}
          maxLength={2000}
          dir="auto"
          value={r.text}
          onChange={(e) => set({ text: e.target.value })}
          placeholder={app ? 'What did you do, what did you expect, and what happened instead?' : 'e.g. The balance shows “Err 4” and won’t tare.'}
        />
      </FormField>

      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-foreground/80">How urgent?</legend>
        <div className="inline-flex rounded-lg border p-0.5" role="radiogroup" aria-label="How urgent">
          {URGENCY.map((u) => (
            <button
              key={u.value}
              type="button"
              role="radio"
              aria-checked={r.urgency === u.value}
              onClick={() => set({ urgency: u.value })}
              className={cn(
                'rounded-md px-3 py-1.5 text-[0.8rem]',
                r.urgency === u.value ? (u.value === 'urgent' ? 'bg-brand-crimson text-white' : 'bg-brand-teal text-white') : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {u.label}
            </button>
          ))}
        </div>
      </fieldset>

      <FormField label={app ? 'Screenshot (optional)' : 'Photo (optional)'}>
        <PhotoField value={r.photo || null} onChange={(photo) => set({ photo: photo ?? '' })} max={640} alt="The report’s photo" />
      </FormField>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !ready}>
          {busy ? 'Sending…' : 'Send the report'}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** The room of the picked place (the room itself when only a room is picked). */
function useWhere(db: Snapshot, r: Report) {
  return useMemo(() => {
    const section = db.sections.find((s) => s.id === r.sectionId)
    const unit = db.units.find((u) => u.id === (section?.unitId || r.unitId))
    const piece = db.rooms.find((x) => x.id === (unit?.roomId || r.roomId))
    const roomId = piece ? piece.partOf || piece.id : ''
    return { roomId, unit, section }
  }, [db, r.sectionId, r.unitId, r.roomId])
}

function WherePicker({ db, r, where, set }: { db: Snapshot; r: Report; where: ReturnType<typeof useWhere>; set: (p: Partial<Report>) => void }) {
  const [picking, setPicking] = useState(false)
  const rooms = db.rooms.filter((x) => !x.partOf).sort(byName)
  const pieces = new Set([where.roomId, ...db.rooms.filter((x) => x.partOf === where.roomId).map((x) => x.id)])
  const units = db.units.filter((u) => pieces.has(u.roomId) && u.type !== 'wall').sort(byName)
  const sections = where.unit ? db.sections.filter((s) => s.unitId === where.unit!.id).sort((a, b) => a.index - b.index) : []

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-xs font-medium text-foreground/80">Where is it?</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Select value={where.roomId || NONE} onValueChange={(v) => set({ roomId: v === NONE ? '' : v, unitId: '', sectionId: '' })}>
          <SelectTrigger className="w-full min-w-0" aria-label="Room">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Choose the room</SelectItem>
            {rooms.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                {x.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={where.unit?.id || NONE} disabled={!where.roomId} onValueChange={(v) => set({ roomId: where.roomId, unitId: v === NONE ? '' : v, sectionId: '' })}>
          <SelectTrigger className="w-full min-w-0" aria-label="Cabinet, bench or instrument">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Somewhere in the room</SelectItem>
            {units.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={where.section?.id || NONE} disabled={sections.length === 0} onValueChange={(v) => set({ sectionId: v === NONE ? '' : v })}>
          <SelectTrigger className="w-full min-w-0" aria-label="Shelf or drawer">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{!where.unit ? 'Shelf or drawer' : sections.length ? 'Not one shelf' : 'No shelves'}</SelectItem>
            {sections.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setPicking(true)}>
          <MapIcon /> Pick on the map
        </Button>
        <Input
          aria-label="Where exactly"
          className="h-8 min-w-48 flex-1 text-sm"
          placeholder="Where exactly? e.g. left corner, behind the balance"
          value={r.spot}
          onChange={(e) => set({ spot: e.target.value })}
          dir="auto"
        />
      </div>
      <MapPickerDialog
        open={picking}
        onOpenChange={setPicking}
        anyUnit
        sectionId={r.sectionId}
        unitId={r.unitId}
        onPick={(sectionId, unitId) => {
          const unit = db.units.find((u) => u.id === unitId)
          set({ sectionId, unitId, roomId: unit?.roomId ?? '' })
        }}
      />
    </fieldset>
  )
}
