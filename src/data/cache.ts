import { normalizeSnapshot } from './ops'
import type { Snapshot } from './types'

const KEY = 'lsm-cache-v1'

export function readCache(): Snapshot | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? normalizeSnapshot(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

export function writeCache(db: Snapshot) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db))
  } catch {
    // Storage full or blocked: the app still works, just without an offline copy.
  }
}

const PREFS = { passcode: 'lsm-passcode', who: 'lsm-who' }

export const prefs = {
  get passcode() {
    return localStorage.getItem(PREFS.passcode) ?? ''
  },
  set passcode(v: string) {
    if (v) localStorage.setItem(PREFS.passcode, v)
    else localStorage.removeItem(PREFS.passcode)
  },
  get who() {
    return localStorage.getItem(PREFS.who) ?? ''
  },
  set who(v: string) {
    localStorage.setItem(PREFS.who, v)
  },
}
