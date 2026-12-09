import { beforeEach, describe, expect, it, vi } from 'vitest'

// In-memory localStorage for prefs/cache.
const mem = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
})

const fetchAll = vi.fn()
const mutate = vi.fn()
vi.mock('./api', () => ({ api: { isMock: false, fetchAll: (...a: unknown[]) => fetchAll(...a), mutate: (...a: unknown[]) => mutate(...a) } }))

const { useStore } = await import('./store')
const { starterSnapshot } = await import('./starter')

beforeEach(() => {
  fetchAll.mockReset()
  mutate.mockReset()
  mem.clear()
  mem.set('lsm-passcode', 'pw')
  mem.set('lsm-who', 'Dana')
  useStore.setState({ db: starterSnapshot(), status: 'loading', saving: 0, toast: null })
})

describe('store sync', () => {
  it('goes offline (read-only) when the Sheet is unreachable but a copy exists', async () => {
    fetchAll.mockRejectedValue(new Error('network'))
    await useStore.getState().load()
    expect(useStore.getState().status).toBe('offline')
    expect(await useStore.getState().mutate({ type: 'adjust', id: 'ex-1', delta: 1 })).toBe(false)
    expect(mutate).not.toHaveBeenCalled()
    expect(useStore.getState().toast?.text).toMatch(/Offline/)
  })

  it('comes back online and caches what it loaded', async () => {
    fetchAll.mockResolvedValue(starterSnapshot())
    await useStore.getState().load()
    expect(useStore.getState().status).toBe('online')
    expect(mem.get('lsm-cache-v1')).toBeTruthy()
  })

  it('applies a change optimistically, then keeps the Sheet’s answer', async () => {
    useStore.setState({ status: 'online' })
    const server = starterSnapshot()
    server.items[0].quantity = 42
    let seenOptimistic = -1
    mutate.mockImplementation(async () => {
      seenOptimistic = useStore.getState().db.items[0].quantity
      return { ok: true, data: server }
    })
    expect(await useStore.getState().mutate({ type: 'adjust', id: 'ex-1', delta: 1 })).toBe(true)
    expect(seenOptimistic).toBe(starterSnapshot().items[0].quantity + 1)
    expect(useStore.getState().db.items[0].quantity).toBe(42)
    expect(mutate.mock.calls[0][0]).toMatchObject({ passcode: 'pw', who: 'Dana' })
  })

  it('on a conflict shows the latest data and tells the user', async () => {
    useStore.setState({ status: 'online' })
    const latest = starterSnapshot()
    latest.units[0].name = 'Renamed by someone else'
    mutate.mockResolvedValue({ ok: false, error: 'conflict', message: 'x', data: latest })
    const unit = useStore.getState().db.units[0]
    expect(await useStore.getState().mutate({ type: 'upsert', entity: 'units', record: { ...unit, x: 1 } })).toBe(false)
    expect(useStore.getState().db.units[0].name).toBe('Renamed by someone else')
    expect(useStore.getState().toast?.text).toMatch(/Someone else/)
  })

  it('forgets a rejected passcode and rolls back', async () => {
    useStore.setState({ status: 'online' })
    mutate.mockResolvedValue({ ok: false, error: 'bad_passcode', message: 'Wrong passcode' })
    const before = useStore.getState().db.items[0].quantity
    await useStore.getState().mutate({ type: 'adjust', id: 'ex-1', delta: 1 })
    expect(useStore.getState().db.items[0].quantity).toBe(before)
    expect(mem.has('lsm-passcode')).toBe(false)
  })
})
