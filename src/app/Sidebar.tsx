import { NavLink, useNavigate } from 'react-router'
import { FlaskRound, Hexagon, Megaphone, Moon, Plus, Search, ShoppingCart, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { useStore } from '@/data/store'
import { isOpen } from '@/lib/reports'
import { cn } from '@/lib/utils'
import { startReport } from '@/pages/reports/ReportDialog'
import { AccountRow } from './AccountRow'
import { Logo } from './Logo'
import { NAV_BOTTOM, NAV_GROUPS, type NavItem } from './nav'
import { useTheme } from './theme'
import { useUi } from './ui-store'

function NavRow({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  // Reports show how many are open; red when one of them is urgent.
  const reports = useStore((s) => s.reports)
  const open = item.to === '/reports' ? reports.filter(isOpen) : []
  const count = open.length
  const urgent = open.some((r) => r.urgency === 'urgent')
  return (
    <NavLink
      data-tour={`nav${item.to}`}
      to={item.to}
      end={item.to === '/'}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[0.88rem] text-sidebar-foreground/80 transition-colors',
          'hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground',
          isActive && 'bg-sidebar-accent font-medium text-brand-crimson hover:text-brand-crimson',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            aria-hidden
            className={cn(
              'absolute top-2 bottom-2 left-0 w-[3px] rounded-r bg-sidebar-primary transition-opacity',
              isActive ? 'opacity-100' : 'opacity-0',
            )}
          />
          <item.icon className="size-4 shrink-0" strokeWidth={1.75} />
          {item.label}
          {count > 0 && (
            <span
              aria-label={`${count} open`}
              className={cn('tabular ml-auto rounded-full px-1.5 text-[0.7rem] font-medium', urgent ? 'bg-brand-crimson text-white' : 'bg-muted text-muted-foreground')}
            >
              {count}
            </span>
          )}
        </>
      )}
    </NavLink>
  )
}

/** The app's navigation. On phones it is shown inside a slide-in sheet (onNavigate closes it). */
export function Sidebar({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const { theme, toggle } = useTheme()
  const openPalette = useUi((s) => s.setPaletteOpen)
  const navigate = useNavigate()
  const go = (to: string) => {
    navigate(to)
    onNavigate?.()
  }

  return (
    <aside className={cn('flex h-full w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar', className)}>
      <div className="px-4 pt-5 pb-4">
        <Logo />
      </div>

      <div className="flex flex-col gap-2 px-3 pb-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="w-full justify-start" data-tour="new">
              <Plus /> New…
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onSelect={() => go('/reagents/new')}>
              <FlaskRound /> Reagent
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => go('/products/new')}>
              <Hexagon /> Product
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => go('/reorder?new=1')}>
              <ShoppingCart /> Reorder request
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                onNavigate?.()
                startReport()
              }}
            >
              <Megaphone /> Problem report
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <button
          type="button"
          data-tour="quick-find"
          onClick={() => {
            onNavigate?.()
            openPalette(true)
          }}
          className="flex h-9 w-full items-center gap-2 rounded-md border border-sidebar-border bg-background/80 px-2.5 text-[0.84rem] text-muted-foreground transition-colors hover:border-ring hover:text-foreground"
        >
          <Search className="size-3.5" />
          Quick find…
          <span className="ml-auto flex gap-0.5">
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-2">
        {NAV_GROUPS.map((g) => (
          <div key={g.title} className="flex flex-col gap-0.5">
            <div className="px-2.5 pb-1 text-[0.68rem] font-medium tracking-[0.1em] text-muted-foreground uppercase">{g.title}</div>
            {g.items.map((item) => (
              <NavRow key={item.to} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        ))}
      </nav>

      <div className="flex flex-col gap-0.5 border-t border-sidebar-border px-3 py-3">
        {NAV_BOTTOM.map((item) => (
          <NavRow key={item.to} item={item} onNavigate={onNavigate} />
        ))}
        <button
          type="button"
          onClick={toggle}
          className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[0.88rem] text-sidebar-foreground/80 hover:bg-sidebar-accent/70"
        >
          {theme === 'light' ? <Moon className="size-4" strokeWidth={1.75} /> : <Sun className="size-4" strokeWidth={1.75} />}
          {theme === 'light' ? 'Dark mode' : 'Light mode'}
        </button>
        <div className="mt-1 border-t border-sidebar-border pt-2">
          <AccountRow onNavigate={onNavigate} />
        </div>
      </div>
    </aside>
  )
}
