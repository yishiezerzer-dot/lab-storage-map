import { create } from 'zustand'

/** App-wide UI state that is not data: the Ctrl+K palette and the phone menu. */
export const useUi = create<{
  paletteOpen: boolean
  menuOpen: boolean
  setPaletteOpen: (open: boolean) => void
  setMenuOpen: (open: boolean) => void
}>()((set) => ({
  paletteOpen: false,
  menuOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setMenuOpen: (menuOpen) => set({ menuOpen }),
}))
