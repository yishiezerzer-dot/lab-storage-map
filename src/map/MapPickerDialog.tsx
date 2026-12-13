// "Pick on the map": the 3D map in a window; click a cabinet, then a shelf or drawer, then "Put it here".
import { useEffect, useRef } from 'react'
import { MapPin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useStore } from '@/data/store'
import { LabScene } from '@/scene/LabScene'
import { TYPE_LABEL, isStorage } from '@/scene/geometry'
import { SearchBar } from '@/ui/SearchBar'
import { cn } from '@/lib/utils'

/** anyUnit: any cabinet, bench or instrument may be picked, the shelf is optional (problem reports). */
export function MapPickerDialog({
  open,
  onOpenChange,
  sectionId,
  onPick,
  anyUnit = false,
  unitId = '',
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  sectionId: string
  onPick: (sectionId: string, unitId: string) => void
  anyUnit?: boolean
  unitId?: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[94vh] w-[96vw] max-w-none flex-col gap-3 p-4 sm:max-w-none md:p-5">
        <DialogHeader>
          <DialogTitle>{anyUnit ? 'Where is the problem?' : 'Pick the place on the map'}</DialogTitle>
          <DialogDescription>
            {anyUnit ? 'Click the cabinet, bench or instrument; then a shelf or drawer if it is on one.' : 'Click a cabinet, fridge or drawer unit, then the shelf or drawer.'}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <Picker
            initial={sectionId}
            initialUnit={unitId}
            anyUnit={anyUnit}
            onCancel={() => onOpenChange(false)}
            onPick={(id, unit) => {
              onPick(id, unit)
              onOpenChange(false)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function Picker({
  initial,
  initialUnit,
  anyUnit,
  onCancel,
  onPick,
}: {
  initial: string
  initialUnit: string
  anyUnit: boolean
  onCancel: () => void
  onPick: (sectionId: string, unitId: string) => void
}) {
  const db = useStore((s) => s.db)
  const unitId = useStore((s) => s.selectedUnitId)
  const sectionId = useStore((s) => s.selectedSectionId)
  const saved = useRef(useStore.getState())

  // The map's selection and edit mode are shared with the Map page: borrow them, then put them back.
  useEffect(() => {
    const s = useStore.getState()
    s.setEditMode(false)
    const start = db.sections.find((x) => x.id === initial)
    if (start) s.select(start.unitId, start.id, true)
    else if (initialUnit && db.units.some((u) => u.id === initialUnit)) s.select(initialUnit, null, true)
    else s.select(null)
    const before = saved.current
    return () => {
      useStore.setState({ selectedUnitId: before.selectedUnitId, selectedSectionId: before.selectedSectionId, hoveredUnitId: null })
      useStore.getState().setEditMode(before.editMode)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const unit = db.units.find((u) => u.id === unitId)
  const room = unit && db.rooms.find((r) => r.id === unit.roomId)
  const sections = unit ? db.sections.filter((s) => s.unitId === unit.id).sort((a, b) => a.index - b.index) : []
  const sectionHere = sections.some((s) => s.id === sectionId)

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-[#f4f5f7] text-foreground">
      <LabScene />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 p-3 md:pr-[400px]">
        <div className="pointer-events-auto">
          <SearchBar />
        </div>
      </div>

      <aside
        aria-label="Shelves and drawers"
        className="absolute inset-x-0 bottom-0 z-20 flex max-h-[55%] flex-col rounded-t-2xl bg-card shadow-[0_-8px_30px_rgba(15,23,42,0.12)] ring-1 ring-border md:inset-x-auto md:top-3 md:right-3 md:bottom-3 md:max-h-none md:w-[380px] md:rounded-2xl md:shadow-xl"
      >
        <header className="border-b border-border px-5 py-3">
          {unit ? (
            <>
              <h3 className="truncate text-base font-semibold">{unit.name}</h3>
              <p className="truncate text-xs text-muted-foreground">
                {room?.name} · {TYPE_LABEL[unit.type]}
              </p>
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <MapPin className="size-4" /> Click a cabinet on the map, or find it with the search box.
            </p>
          )}
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain p-2" role="radiogroup" aria-label="Shelf or drawer">
          {unit && anyUnit && (
            <button
              type="button"
              role="radio"
              aria-checked={!sectionHere}
              onClick={() => useStore.getState().select(unit.id, null)}
              onDoubleClick={() => onPick('', unit.id)}
              className={cn('flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm', !sectionHere ? 'bg-brand-teal/10 font-medium text-brand-teal ring-1 ring-brand-teal/40' : 'hover:bg-muted')}
            >
              The {unit.name} itself, not one shelf
            </button>
          )}
          {unit && !anyUnit && !isStorage(unit.type) && <p className="px-3 py-2 text-sm text-muted-foreground">This one isn't storage. Pick a cabinet, fridge or drawer unit.</p>}
          {unit && !anyUnit && isStorage(unit.type) && sections.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">No shelves or drawers yet. Add them on the Map page in Edit mode.</p>}
          {sections.map((s) => {
            const count = db.items.filter((i) => i.sectionId === s.id).length
            const on = s.id === sectionId
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => useStore.getState().select(unit!.id, s.id)}
                onDoubleClick={() => onPick(s.id, unit!.id)}
                className={cn('flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm', on ? 'bg-brand-teal/10 font-medium text-brand-teal ring-1 ring-brand-teal/40' : 'hover:bg-muted')}
              >
                {s.label}
                <span className="text-xs text-muted-foreground tabular-nums">{count ? `${count} item${count === 1 ? '' : 's'}` : 'empty'}</span>
              </button>
            )
          })}
        </div>
        <footer className="flex justify-end gap-2 border-t border-border p-3">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          {anyUnit ? (
            <Button disabled={!unit} onClick={() => unit && onPick(sectionHere ? sectionId! : '', unit.id)}>
              It’s here
            </Button>
          ) : (
            <Button disabled={!sectionId || !sectionHere} onClick={() => sectionId && unit && onPick(sectionId, unit.id)}>
              Put it here
            </Button>
          )}
        </footer>
      </aside>
    </div>
  )
}
