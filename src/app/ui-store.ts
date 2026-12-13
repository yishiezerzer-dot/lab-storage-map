import { create } from 'zustand'
import type { Report } from '@/data/types'

/** App-wide UI state that is not data: the Ctrl+K palette, the phone menu, the report-a-problem dialog. */
export const useUi = create<{
  paletteOpen: boolean
  menuOpen: boolean
  setPaletteOpen: (open: boolean) => void
  setMenuOpen: (open: boolean) => void
  /** The report being written (its location and item filled in from where it was opened), or null. */
  report: Partial<Report> | null
  setReport: (report: Partial<Report> | null) => void
}>()((set) => ({
  paletteOpen: false,
  menuOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setMenuOpen: (menuOpen) => set({ menuOpen }),
  report: null,
  setReport: (report) => set({ report }),
}))
