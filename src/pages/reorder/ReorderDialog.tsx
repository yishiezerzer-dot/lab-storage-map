import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { newId } from '@/data/ops'
import { useStore } from '@/data/store'
import type { Item } from '@/data/types'
import { FormField } from '../items/parts'

/** "We need more X": adds a line to the reorder list, optionally linked to an item. */
export function ReorderDialog({ open, onOpenChange, item }: { open: boolean; onOpenChange: (open: boolean) => void; item?: Item }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted only while open, so the fields start fresh each time. */}
        {open && <ReorderForm item={item} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function ReorderForm({ item, onDone }: { item?: Item; onDone: () => void }) {
  const navigate = useNavigate()
  const mutate = useStore((s) => s.mutate)
  const already = useStore((s) => (item ? s.db.reorder.find((r) => r.itemId === item.id && r.status !== 'arrived') : undefined))
  const [name, setName] = useState(item?.name ?? '')
  const [amount, setAmount] = useState(item?.containerSize ?? '')
  const [note, setNote] = useState(item?.supplier ? [item.supplier, item.catalogNo].filter(Boolean).join(' ') : '')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    const ok = await mutate({
      type: 'upsert',
      entity: 'reorder',
      record: { id: newId('reorder'), name: name.trim(), itemId: item?.id ?? '', amount: amount.trim(), note: note.trim(), status: 'needed' },
    })
    setBusy(false)
    if (!ok) return
    onDone()
    toast.success(`Added ${name.trim()} to the reorder list`, { action: { label: 'Open the list', onClick: () => navigate('/reorder') } })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) void save()
      }}
      className="grid gap-4"
    >
      <DialogHeader>
        <DialogTitle>We need more…</DialogTitle>
        <DialogDescription>Adds it to the lab's reorder list, where it's marked ordered and then arrived.</DialogDescription>
      </DialogHeader>
      {already && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          Already on the list ({already.status}, asked by {already.requestedBy}).
        </p>
      )}
      <FormField label="What" htmlFor="r-name">
        <Input id="r-name" autoFocus={!item} required value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="How much" htmlFor="r-amount">
          <Input id="r-amount" placeholder="e.g. 2 × 100 g" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </FormField>
        <FormField label="Note" htmlFor="r-note">
          <Input id="r-note" placeholder="Supplier, catalog no., urgency…" value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !name.trim()}>
          {busy ? 'Adding…' : 'Add to the list'}
        </Button>
      </DialogFooter>
    </form>
  )
}
