import { useEffect } from 'react'
import { useStore } from '@/data/store'
import { LabScene } from '@/scene/LabScene'
import { AuthDialog, EmptyState, Toast, Toolbar } from '@/ui/Chrome'
import { ConfirmHost } from '@/ui/confirm'
import { SearchBar } from '@/ui/SearchBar'
import { UnitPanel } from '@/ui/UnitPanel'

/** The 3D lab map, filling the page area next to the sidebar. */
export function MapPage() {
  const panelOpen = useStore((s) => s.selectedUnitId !== null)

  // Escape closes the unit panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useStore.getState().authOpen) useStore.getState().select(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#f4f5f7] text-slate-900">
      <LabScene />
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-wrap items-start gap-2 p-3 ${panelOpen ? 'md:pr-[400px]' : ''}`}
      >
        <div className="pointer-events-auto flex min-w-[min(100%,260px)] flex-1 items-center gap-3">
          <SearchBar />
        </div>
        <div className="pointer-events-auto">
          <Toolbar />
        </div>
      </div>
      <UnitPanel />
      <EmptyState />
      <AuthDialog />
      <Toast />
      <ConfirmHost />
    </div>
  )
}
