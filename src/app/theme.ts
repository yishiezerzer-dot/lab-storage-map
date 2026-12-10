import { create } from 'zustand'

type Theme = 'light' | 'dark'
const KEY = 'lsm-theme'

const initial = (): Theme => (localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light')

export const useTheme = create<{ theme: Theme; toggle: () => void }>()((set, get) => ({
  theme: initial(),
  toggle() {
    const theme = get().theme === 'light' ? 'dark' : 'light'
    localStorage.setItem(KEY, theme)
    set({ theme })
  },
}))

export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
}
