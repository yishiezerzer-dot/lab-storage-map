import { Minus, Pencil, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useStore } from '@/data/store'
import type { Item, Section, Unit } from '@/data/types'
import { isStorage, TYPE_LABEL } from '@/scene/geometry'
import { ItemDialog, type ItemDraft } from './ItemDialog'
import { SectionsEditor, UnitForm } from './UnitForm'

export function UnitPanel() {
  const db = useStore((s) => s.db)
  const unitId = useStore((s) => s.selectedUnitId)
  const sectionId = useStore((s) => s.selectedSectionId)
  const editMode = useStore((s) => s.editMode)
  const [draft, setDraft] = useState<ItemDraft | null>(null)

  const unit = db.units.find((u) => u.id === unitId)
  if (!unit) return null
  const room = db.rooms.find((r) => r.id === unit.roomId)
  const sections = db.sections.filter((s) => s.unitId === unit.id).sort((a, b) => a.index - b.index)
  const storage = isStorage(unit.type)

  const close = () => {
    useStore.getState().select(null)
    useStore.getState().flyTo('overview')
  }

  return (
    <aside
      aria-label={unit.name}
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-[55vh] flex-col rounded-t-2xl bg-white shadow-[0_-8px_30px_rgba(15,23,42,0.12)] ring-1 ring-slate-200 md:inset-x-auto md:top-3 md:right-3 md:bottom-3 md:max-h-none md:w-[380px] md:rounded-2xl md:shadow-xl"
    >
      <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-200 md:hidden" />
      <header className="flex items-start gap-3 border-b border-slate-100 px-5 pt-3 pb-3 md:pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-slate-900">{unit.name}</h2>
          <p className="truncate text-xs text-slate-500">
            {room?.name} · {TYPE_LABEL[unit.type]}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={close}>
          <X />
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {editMode && <UnitForm key={unit.id + unit.version} unit={unit} />}

        {storage && (
          <div className="mt-2 space-y-1.5">
            {!editMode && (
              <p className="px-2 pt-1 text-xs text-slate-500">Turn on Edit mode to add items or change amounts.</p>
            )}
            {sections.map((section) => (
              <SectionBlock
                key={section.id}
                unit={unit}
                section={section}
                items={db.items.filter((i) => i.sectionId === section.id)}
                active={section.id === sectionId}
                editMode={editMode}
                onEdit={setDraft}
              />
            ))}
            {sections.length === 0 && (
              <p className="px-2 py-4 text-sm text-slate-500">No shelves or drawers yet. Add them in Edit mode.</p>
            )}
          </div>
        )}
        {editMode && storage && <SectionsEditor unit={unit} sections={sections} />}
      </div>

      {draft && <ItemDialog draft={draft} onClose={() => setDraft(null)} />}
    </aside>
  )
}

function SectionBlock({
  unit,
  section,
  items,
  active,
  editMode,
  onEdit,
}: {
  unit: Unit
  section: Section
  items: Item[]
  active: boolean
  editMode: boolean
  onEdit: (d: ItemDraft) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [active])
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div ref={ref} className={`rounded-xl px-2 py-1.5 transition-colors ${active ? 'bg-blue-50 ring-1 ring-blue-200' : ''}`}>
      <button
        className="flex w-full items-center justify-between rounded-md px-1 py-1 text-left"
        onClick={() => useStore.getState().select(unit.id, section.id)}
      >
        <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{section.label}</span>
        <span className="text-[11px] text-slate-400 tabular-nums">{items.length || ''}</span>
      </button>
      {sorted.length === 0 && !editMode && <p className="px-1 pb-1 text-sm text-slate-400">Empty</p>}
      <ul className="divide-y divide-slate-100">
        {sorted.map((item) => (
          <ItemRow key={item.id} item={item} editMode={editMode} onEdit={() => onEdit({ item, sectionId: section.id })} />
        ))}
      </ul>
      {editMode && (
        <button
          className="mt-1 flex items-center gap-1 rounded-md px-1 py-1.5 text-sm font-medium text-blue-600 hover:text-blue-700"
          onClick={() => onEdit({ sectionId: section.id })}
        >
          <Plus className="size-4" /> Add item
        </button>
      )}
    </div>
  )
}

function ItemRow({ item, editMode, onEdit }: { item: Item; editMode: boolean; onEdit: () => void }) {
  const { mutate } = useStore.getState()
  const adjust = (delta: number) => void mutate({ type: 'adjust', id: item.id, delta })

  return (
    <li className="flex items-center gap-2 py-2 pl-1">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900">
          {item.name}
          {item.isExample && (
            <span className="ml-1.5 rounded bg-amber-100 px-1 py-px align-middle text-[10px] font-semibold text-amber-700 uppercase">
              example
            </span>
          )}
        </p>
        {(item.category || item.notes) && (
          <p className="truncate text-xs text-slate-500">{[item.category, item.notes].filter(Boolean).join(' · ')}</p>
        )}
      </div>
      {editMode ? (
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label={`One less ${item.name}`} onClick={() => adjust(-1)} disabled={item.quantity <= 0}>
            <Minus />
          </Button>
          <span className="min-w-14 text-center text-sm text-slate-800 tabular-nums">
            {item.quantity}
            <span className="block text-[10px] leading-tight text-slate-500">{item.unit}</span>
          </span>
          <Button variant="outline" size="icon" aria-label={`One more ${item.name}`} onClick={() => adjust(1)}>
            <Plus />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Edit ${item.name}`} onClick={onEdit}>
            <Pencil />
          </Button>
        </div>
      ) : (
        <span className={`shrink-0 text-sm tabular-nums ${item.quantity === 0 ? 'text-red-600' : 'text-slate-700'}`}>
          {item.quantity} <span className="text-xs text-slate-500">{item.unit}</span>
        </span>
      )}
    </li>
  )
}
