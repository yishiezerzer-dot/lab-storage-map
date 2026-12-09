import { useEffect } from 'react'
import { startSync, useStore } from '@/data/store'
import { LabScene } from '@/scene/LabScene'
import { AuthDialog, EmptyState, Toast, Toolbar } from '@/ui/Chrome'
import { ConfirmHost } from '@/ui/confirm'
import { SearchBar } from '@/ui/SearchBar'
import { UnitPanel } from '@/ui/UnitPanel'

export default function App() {
  useEffect(() => startSync(), [])
  const panelOpen = useStore((s) => s.selectedUnitId !== null)

  // Escape closes the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useStore.getState().authOpen) useStore.getState().select(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#f4f5f7] text-slate-900 antialiased">
      <LabScene />
      <div
        className={`pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-wrap items-start gap-2 p-3 ${panelOpen ? 'md:pr-[400px]' : ''}`}
      >
        <div className="pointer-events-auto flex min-w-[min(100%,260px)] flex-1 items-center gap-3">
          <h1 className={`hidden shrink-0 text-sm font-semibold text-slate-700 ${panelOpen ? '' : 'lg:block'}`}>Lab Storage Map</h1>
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
