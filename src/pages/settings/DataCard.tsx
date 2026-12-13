// Export (Excel + full download) and Import (an Excel list of items, or a full download into an empty database).
import { useMemo, useRef, useState } from 'react'
import { FileDown, FileJson, FileUp, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { backend } from '@/data/backend'
import { useStore } from '@/data/store'
import type { ItemKind, Snapshot } from '@/data/types'
import { download } from '@/lib/download'
import { downloadItemsXlsx } from '@/lib/exportItems'
import { importOps, makeBackup, planImport, readBackup, restoreData, type Backup, type Cell, type ImportPlan } from '@/lib/importItems'
import { placesOf, todayISO } from '@/lib/items'
import { isLabsuit, labsuitRows } from '@/lib/labsuit'

type Pending = { kind: 'items'; fileName: string; rows: Cell[][] } | { kind: 'restore'; fileName: string; backup: Backup; data: Snapshot; leftOut: number }

export function DataCard() {
  const db = useStore((s) => s.db)
  const settings = useStore((s) => s.settings)
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [reading, setReading] = useState(false)

  const exportExcel = () => downloadItemsXlsx(db.items, placesOf(db), `lab-inventory-${todayISO()}.xlsx`)
  const exportAll = () => download(new Blob([JSON.stringify(makeBackup(db, settings), null, 1)], { type: 'application/json' }), `lab-storage-backup-${todayISO()}.json`)

  const open = async (f: File) => {
    setReading(true)
    try {
      if (f.name.toLowerCase().endsWith('.json')) {
        const backup = readBackup(await f.text())
        const r = restoreData(backup, db, user?.uid ?? '')
        if ('problem' in r) return void toast.error(r.problem)
        setPending({ kind: 'restore', fileName: f.name, backup, data: r.data, leftOut: r.leftOut })
      } else {
        const { default: readXlsxFile } = await import('read-excel-file/browser')
        const sheets = await readXlsxFile(f)
        setPending({ kind: 'items', fileName: f.name, rows: (sheets[0]?.data ?? []) as Cell[][] })
      }
    } catch (e) {
      toast.error(`Couldn't read ${f.name}: ${(e as Error).message}`)
    } finally {
      setReading(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading font-medium">Export and import</CardTitle>
        <CardDescription>Download the inventory as a spreadsheet or as a full backup, or bring items in from a spreadsheet.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-2">
        <div className="grid content-start gap-2">
          <p className="text-sm font-medium">Export</p>
          <Button variant="outline" className="justify-start" onClick={() => void exportExcel()}>
            <FileDown /> Excel: all reagents and products
          </Button>
          <Button variant="outline" className="justify-start" onClick={exportAll}>
            <FileJson /> Full download (backup)
          </Button>
          <p className="text-xs text-muted-foreground">
            The backup has the rooms, cabinets, items, reorder list and settings (photos are not included). Your private items are in your downloads only.
          </p>
        </div>
        <div className="grid content-start gap-2">
          <p className="text-sm font-medium">Import</p>
          <Button variant="outline" className="justify-start" disabled={reading} onClick={() => fileRef.current?.click()}>
            {reading ? <Loader2 className="animate-spin" /> : <FileUp />} Choose an Excel file or a backup
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.json"
            className="hidden"
            aria-label="File to import"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void open(f)
            }}
          />
          <p className="text-xs text-muted-foreground">
            Excel: one item per row, with at least a <span className="font-medium">Name</span> column; the columns of the Excel export work best. Rows with an
            ID from an export update that item; the others are added. You see what will happen before anything is saved.
          </p>
          {!user || !role ? <p className="text-xs text-brand-crimson">Importing needs a lab member’s sign-in.</p> : null}
        </div>
      </CardContent>
      {pending?.kind === 'items' && <ImportItemsDialog pending={pending} onClose={() => setPending(null)} />}
      {pending?.kind === 'restore' && <RestoreDialog pending={pending} onClose={() => setPending(null)} isAdmin={role === 'admin'} />}
    </Card>
  )
}

function ImportItemsDialog({ pending, onClose }: { pending: Extract<Pending, { kind: 'items' }>; onClose: () => void }) {
  const db = useStore((s) => s.db)
  const [kind, setKind] = useState<ItemKind>('reagent')
  const [progress, setProgress] = useState<number | null>(null)
  // A LabSuit export is read through its own column and location mapping first.
  const labsuit = useMemo(() => (isLabsuit(pending.rows) ? labsuitRows(pending.rows, db) : null), [pending.rows, db])
  const plan: ImportPlan = useMemo(() => planImport(labsuit?.rows ?? pending.rows, db, kind), [labsuit, pending.rows, db, kind])
  // Where the new items go, per cabinet, so the result can be checked before saving.
  const where = useMemo(() => {
    const places = placesOf(db)
    const n = new Map<string, number>()
    for (const c of plan.creates) {
      const unit = c.sectionId ? places.get(c.sectionId)?.unit.name : undefined
      const k = unit ?? 'No location yet'
      n.set(k, (n.get(k) ?? 0) + 1)
    }
    return [...n].sort((a, b) => b[1] - a[1])
  }, [plan, db])
  const count = plan.creates.length + plan.updates.length

  const run = async () => {
    const ops = importOps(plan)
    setProgress(0)
    for (let i = 0; i < ops.length; i++) {
      // Not an undo step: an import is undone by importing again or deleting.
      const ok = await useStore.getState().mutate(ops[i], { history: false })
      if (!ok) {
        setProgress(null)
        return void toast.error(i ? `Stopped after ${i * 40} items; the rest were not imported.` : 'Nothing was imported.')
      }
      setProgress(i + 1)
    }
    toast.success(`Imported ${count} item${count === 1 ? '' : 's'}.`)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && progress === null && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import from {pending.fileName}</DialogTitle>
          <DialogDescription>Nothing is saved until you press Import.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          {labsuit && (
            <p className="text-xs text-muted-foreground">
              LabSuit export: rows are matched to items by their serial number (in Code), and locations follow the lab's LabSuit mapping. Prices and owners are
              left out. Items already in the app keep their shelf.
            </p>
          )}
          <ul className="grid gap-1">
            <li>
              <span className="font-medium tabular">{plan.creates.length}</span> new item{plan.creates.length === 1 ? '' : 's'}
            </li>
            <li>
              <span className="font-medium tabular">{plan.updates.length}</span> item{plan.updates.length === 1 ? '' : 's'} changed
            </li>
            {plan.skipped.length > 0 && (
              <li>
                <span className="font-medium tabular">{plan.skipped.length}</span> row{plan.skipped.length === 1 ? '' : 's'} left out: {plan.skipped.slice(0, 5).map((s) => `row ${s.row} (${s.reason})`).join(', ')}
              </li>
            )}
          </ul>
          <label className="flex items-center gap-3">
            <span className="text-muted-foreground">Rows without a Kind are</span>
            <Select value={kind} onValueChange={(v) => setKind(v as ItemKind)}>
              <SelectTrigger className="w-36" aria-label="Kind for rows without one">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="reagent">Reagents</SelectItem>
                <SelectItem value="product">Products</SelectItem>
              </SelectContent>
            </Select>
          </label>
          {where.length > 0 && (
            <div className="max-h-40 overflow-y-auto rounded-md bg-muted p-2.5 text-xs">
              <p className="mb-1 font-medium">Where the new items go:</p>
              <ul className="grid gap-0.5">
                {where.map(([unit, n]) => (
                  <li key={unit} className="flex justify-between gap-3">
                    <span>{unit}</span>
                    <span className="tabular">{n}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {labsuit && labsuit.unknownPlaces.length > 0 && (
            <p className="rounded-md bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              No place on the map for: {labsuit.unknownPlaces.join('; ')}. Those rows come in without a location.
            </p>
          )}
          {plan.warnings.length > 0 && (
            <div className="max-h-40 overflow-y-auto rounded-md bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <p className="mb-1 font-medium">Imported with a note:</p>
              <ul className="grid gap-0.5">
                {plan.warnings.slice(0, 30).map((w, i) => (
                  <li key={i}>
                    Row {w.row}: {w.note}
                  </li>
                ))}
                {plan.warnings.length > 30 && <li>and {plan.warnings.length - 30} more</li>}
              </ul>
            </div>
          )}
          {plan.ignoredColumns.length > 0 && <p className="text-xs text-muted-foreground">Columns not used: {plan.ignoredColumns.join(', ')}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={progress !== null} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={count === 0 || progress !== null} onClick={() => void run()}>
            {progress !== null ? (
              <>
                <Loader2 className="animate-spin" /> Saving…
              </>
            ) : (
              `Import ${count} item${count === 1 ? '' : 's'}`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RestoreDialog({ pending, onClose, isAdmin }: { pending: Extract<Pending, { kind: 'restore' }>; onClose: () => void; isAdmin: boolean }) {
  const [busy, setBusy] = useState(false)
  const d = pending.data
  const run = async () => {
    setBusy(true)
    const ok = await useStore.getState().mutate({ type: 'loadStarter', data: d }, { history: false })
    const { user, role } = useStore.getState()
    if (ok && user) await backend.saveSettings(pending.backup.settings, user, role).catch(() => undefined)
    setBusy(false)
    if (ok) {
      toast.success('Backup restored.')
      onClose()
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Restore {pending.fileName}?</DialogTitle>
          <DialogDescription>Saved on {new Date(pending.backup.exportedAt).toLocaleString()}. The database is empty, so everything in the backup is put back.</DialogDescription>
        </DialogHeader>
        <p className="text-sm">
          {d.rooms.filter((r) => !r.partOf).length} rooms, {d.units.length} units, {d.items.length} items and {d.reorder.length} reorder requests.
          {pending.leftOut > 0 && ` ${pending.leftOut} private item${pending.leftOut === 1 ? '' : 's'} of other people can only be restored by them.`}
        </p>
        {!isAdmin && <p className="text-sm text-brand-crimson">Only an admin can restore a backup.</p>}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !isAdmin} onClick={() => void run()}>
            Restore
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
