import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { newId } from '@/data/ops'
import { useStore } from '@/data/store'
import type { Item } from '@/data/types'
import { locationPath } from '@/lib/search'
import { Field, Select, toNum } from './fields'
import { confirmAction } from './confirm'

export type ItemDraft = { item?: Item; sectionId: string }

export function ItemDialog({ draft, onClose }: { draft: ItemDraft; onClose: () => void }) {
  const db = useStore((s) => s.db)
  const { mutate } = useStore.getState()
  const existing = draft.item
  const [name, setName] = useState(existing?.name ?? '')
  const [quantity, setQuantity] = useState(String(existing?.quantity ?? 1))
  const [unitLabel, setUnitLabel] = useState(existing?.unit ?? 'bottles')
  const [category, setCategory] = useState(existing?.category ?? '')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [sectionId, setSectionId] = useState(existing?.sectionId ?? draft.sectionId)
  const [busy, setBusy] = useState(false)

  // Any shelf or drawer in the lab can be the destination ("move to another shelf").
  const locations = db.sections
    .map((s) => {
      const unit = db.units.find((u) => u.id === s.unitId)
      const room = unit && db.rooms.find((r) => r.id === unit.roomId)
      return unit && room ? { value: s.id, label: locationPath(room, unit, s) } : null
    })
    .filter((o): o is { value: string; label: string } => o !== null)
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))

  const save = async () => {
    if (!name.trim()) return
    setBusy(true)
    const record = {
      ...(existing ?? { id: newId('item'), isExample: false }),
      sectionId,
      name: name.trim(),
      quantity: Math.max(0, toNum(quantity, 0)),
      unit: unitLabel.trim(),
      category: category.trim(),
      notes: notes.trim(),
    }
    const ok = await mutate({ type: 'upsert', entity: 'items', record })
    setBusy(false)
    if (ok) onClose()
  }

  const remove = async () => {
    if (!existing || !(await confirmAction(`Remove “${existing.name}” from the inventory?`))) return
    setBusy(true)
    const ok = await mutate({ type: 'delete', entity: 'items', id: existing.id })
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{existing ? 'Edit item' : 'Add item'}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <Field label="Name">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Glycine" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantity">
              <Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </Field>
            <Field label="Unit">
              <Input value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} placeholder="bottles, boxes, g…" />
            </Field>
          </div>
          <Field label="Category">
            <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Amino acid" />
          </Field>
          <Field label="Location">
            <Select value={sectionId} onChange={setSectionId} options={locations} />
          </Field>
          <Field label="Notes">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
          </Field>
          {existing?.updatedAt && (
            <p className="text-xs text-slate-500">
              Last changed by {existing.updatedBy || 'someone'} on {new Date(existing.updatedAt).toLocaleString()}
            </p>
          )}
          <DialogFooter className="mt-1 gap-2 sm:justify-between">
            {existing ? (
              <Button type="button" variant="ghost" className="text-red-600 hover:text-red-700" onClick={remove} disabled={busy}>
                Remove item
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
