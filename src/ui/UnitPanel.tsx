import { ChevronRight, Megaphone, Plus, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useStore } from '@/data/store'
import type { Item, Section, Unit } from '@/data/types'
import { isStorage, TYPE_LABEL } from '@/scene/geometry'
import { KIND_LABEL, todayISO } from '@/lib/items'
import { unitFor } from '@/lib/units'
import { ItemBadges } from '@/pages/items/parts'
import { isOpen, sortReports } from '@/lib/reports'
import { startReport } from '@/pages/reports/ReportDialog'
import { ReportCard } from '@/pages/reports/ReportsPage'
import { SectionsEditor, UnitForm } from './UnitForm'

export function UnitPanel() {
  const db = useStore((s) => s.db)
  const unitId = useStore((s) => s.selectedUnitId)
  const sectionId = useStore((s) => s.selectedSectionId)
  const editMode = useStore((s) => s.editMode)
  const signedIn = useStore((s) => !!s.user)
  const reports = useStore((s) => s.reports)

  const unit = db.units.find((u) => u.id === unitId)
  if (!unit) return null
  const room = db.rooms.find((r) => r.id === unit.roomId)
  const sections = db.sections.filter((s) => s.unitId === unit.id).sort((a, b) => a.index - b.index)
  const storage = isStorage(unit.type)
  const unitSections = new Set(sections.map((s) => s.id))
  const problems = sortReports(reports.filter((r) => isOpen(r) && (r.unitId === unit.id || unitSections.has(r.sectionId))))

  const close = () => {
    useStore.getState().select(null)
    useStore.getState().flyTo('overview')
  }

  return (
    <aside
      aria-label={unit.name}
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-[55vh] flex-col rounded-t-2xl bg-card shadow-[0_-8px_30px_rgba(15,23,42,0.12)] ring-1 ring-border md:inset-x-auto md:top-3 md:right-3 md:bottom-3 md:max-h-none md:w-[380px] md:rounded-2xl md:shadow-xl"
    >
      <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border md:hidden" />
      <header className="flex items-start gap-3 border-b border-border px-5 pt-3 pb-3 md:pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-foreground">{unit.name}</h2>
          <p className="truncate text-xs text-muted-foreground">
            {room?.name} · {TYPE_LABEL[unit.type]}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Report a problem with ${unit.name}`}
          title="Report a problem here"
          onClick={() => startReport({ roomId: unit.roomId, unitId: unit.id, sectionId: sections.some((s) => s.id === sectionId) ? sectionId! : '' })}
        >
          <Megaphone />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={close}>
          <X />
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {editMode && <UnitForm key={unit.id + unit.version} unit={unit} />}

        {problems.length > 0 && (
          <section aria-label="Open problems" className="mt-3">
            <h3 className="mb-1.5 px-2 text-[0.7rem] font-medium tracking-[0.08em] text-brand-crimson uppercase">
              {problems.length === 1 ? '1 open problem' : `${problems.length} open problems`}
            </h3>
            <ul className="grid gap-2">
              {problems.map((r) => (
                <ReportCard key={r.id} r={r} compact />
              ))}
            </ul>
          </section>
        )}

        {storage && (
          <div className="mt-2 space-y-1.5">
            {sections.map((section) => (
              <SectionBlock
                key={section.id}
                unit={unit}
                section={section}
                items={db.items.filter((i) => i.sectionId === section.id)}
                active={section.id === sectionId}
                canAdd={signedIn}
              />
            ))}
            {sections.length === 0 && (
              <p className="px-2 py-4 text-sm text-muted-foreground">No shelves or drawers yet. Add them in Edit mode.</p>
            )}
          </div>
        )}
        {editMode && storage && <SectionsEditor unit={unit} sections={sections} />}
      </div>
    </aside>
  )
}

/** One shelf or drawer: its items (the lab's and your private ones), each opening its page. */
function SectionBlock({ unit, section, items, active, canAdd }: { unit: Unit; section: Section; items: Item[]; active: boolean; canAdd: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [active])
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name))
  const today = todayISO()

  return (
    <div ref={ref} className={`rounded-xl px-2 py-1.5 transition-colors ${active ? 'bg-brand-teal/5 ring-1 ring-brand-teal/30' : ''}`}>
      <div className="flex items-center gap-1">
        <button className="flex min-w-0 flex-1 items-center justify-between rounded-md px-1 py-1 text-left" onClick={() => useStore.getState().select(unit.id, section.id)}>
          <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{section.label}</span>
          <span className="text-[11px] text-muted-foreground tabular-nums">{items.length || ''}</span>
        </button>
        {canAdd && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Add to ${section.label}`} title="Add here">
                <Plus />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {(['reagent', 'product'] as const).map((k) => (
                <DropdownMenuItem key={k} onSelect={() => navigate(`${KIND_LABEL[k].path}/new?section=${section.id}`)}>
                  Add a {KIND_LABEL[k].one} here
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {sorted.length === 0 && <p className="px-1 pb-1 text-sm text-muted-foreground">Empty</p>}
      <ul className="divide-y divide-border">
        {sorted.map((item) => (
          <li key={item.id}>
            <Link to={`${KIND_LABEL[item.kind].path}/${item.id}`} className="group flex items-center gap-2 rounded-md py-2 pr-1 pl-1 hover:bg-muted">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground" dir="auto">
                  {item.name}
                </p>
                {item.category && <p className="truncate text-xs text-muted-foreground">{item.category}</p>}
                <ItemBadges item={item} today={today} className="mt-1 empty:hidden" />
              </div>
              <span className={`shrink-0 text-sm tabular-nums ${item.quantity === 0 ? 'text-red-600' : 'text-foreground/80'}`}>
                {item.quantity} <span className="text-xs text-muted-foreground">{unitFor(item.quantity, item.unit)}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
