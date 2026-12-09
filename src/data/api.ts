import { MOCK_PASSCODE, SHEET_API_URL } from '@/config'
import { applyOp, normalizeSnapshot, OpError, type MutateRequest, type MutateResponse } from './ops'
import { emptySnapshot, type Snapshot } from './types'

export interface Api {
  readonly isMock: boolean
  fetchAll(): Promise<Snapshot>
  mutate(req: MutateRequest): Promise<MutateResponse>
}

/** Google Apps Script web app. POST as text/plain so the browser sends no CORS preflight. */
export function httpApi(url: string): Api {
  return {
    isMock: false,
    async fetchAll() {
      const res = await fetch(url, { method: 'GET', cache: 'no-store' })
      if (!res.ok) throw new Error('Sheet returned ' + res.status)
      const body = await res.json()
      if (!body.ok) throw new Error(body.message || 'Sheet error')
      return normalizeSnapshot(body.data)
    },
    async mutate(req) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(req),
      })
      if (!res.ok) throw new Error('Sheet returned ' + res.status)
      const body = await res.json()
      return body.data ? { ...body, data: normalizeSnapshot(body.data) } : body
    },
  }
}

const MOCK_KEY = 'lsm-mock-db'

/** In-browser stand-in for the Sheet, used until SHEET_API_URL is set (and in tests). */
export function mockApi(storage: Pick<Storage, 'getItem' | 'setItem'> | null = globalThis.localStorage ?? null, latencyMs = 250): Api {
  let memory: Snapshot = emptySnapshot()
  const load = (): Snapshot => {
    const raw = storage?.getItem(MOCK_KEY)
    return raw ? normalizeSnapshot(JSON.parse(raw)) : memory
  }
  const save = (db: Snapshot) => {
    memory = db
    storage?.setItem(MOCK_KEY, JSON.stringify(db))
  }
  const wait = () => new Promise((r) => setTimeout(r, latencyMs))
  return {
    isMock: true,
    async fetchAll() {
      await wait()
      return load()
    },
    async mutate(req) {
      await wait()
      const db = load()
      if (req.passcode !== MOCK_PASSCODE) return { ok: false, error: 'bad_passcode', message: 'Wrong passcode' }
      try {
        const out = applyOp(db, req.op, req.who, new Date().toISOString())
        save(out.db)
        return { ok: true, data: out.db }
      } catch (e) {
        if (e instanceof OpError) return { ok: false, error: e.code, message: e.message, data: db }
        throw e
      }
    },
  }
}

export const api: Api = SHEET_API_URL ? httpApi(SHEET_API_URL) : mockApi()
