import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router'
import { Menu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import triangles from '@/assets/triangles.svg'
import { cn } from '@/lib/utils'
import { Logo } from './Logo'
import { SignInDialog } from './SignInDialog'
import { Sidebar } from './Sidebar'
import { useUi } from './ui-store'

export function AppShell() {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const { menuOpen, setMenuOpen } = useUi()
  // The map fills the whole page; every other page scrolls inside <main> and opens at the top.
  const fullBleed = pathname === '/map'
  useEffect(() => {
    main.current?.scrollTo(0, 0)
  }, [pathname])
  // The phone menu has no place on a wide screen: close it if the window grows past the phone layout.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 768px)')
    const onChange = () => wide.matches && setMenuOpen(false)
    wide.addEventListener('change', onChange)
    return () => wide.removeEventListener('change', onChange)
  }, [setMenuOpen])

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground antialiased">
      <Sidebar className="hidden md:flex" />

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-64 p-0" aria-describedby={undefined} showCloseButton={false}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Sidebar onNavigate={() => setMenuOpen(false)} className="w-full border-r-0" />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3 md:hidden">
          <Button variant="ghost" size="icon" aria-label="Open the menu" onClick={() => setMenuOpen(true)}>
            <Menu />
          </Button>
          <Logo compact />
        </header>
        <main
          ref={main}
          id="main-scroll"
          style={{ '--triangles': `url(${triangles})` } as React.CSSProperties}
          className={cn('relative min-h-0 flex-1', fullBleed ? 'overflow-hidden' : 'triangle-motif overflow-y-auto')}
        >
          {fullBleed ? (
            <Outlet />
          ) : (
            <div className="mx-auto max-w-6xl px-4 pt-6 pb-16 md:px-8 md:pt-9">
              <Outlet />
            </div>
          )}
        </main>
      </div>
      <SignInDialog />
    </div>
  )
}
