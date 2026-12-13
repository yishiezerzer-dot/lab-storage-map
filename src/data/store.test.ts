import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Feed } from './backend'
import { OpError } from './ops'

const mem = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
})

// A fake backend: the test pushes feeds and decides what a save returns.
let push: (feed: Feed) => void = () => {}
let subscribedAs: (string | null)[] = []
const commit = vi.fn()
vi.mock('./backend', () => ({
  backend: {
    kind: 'firebase',
    subscribe: (uid: string | null, onFeed: (f: Feed) => void) => {
      subscribedAs.push(uid)
      push = onFeed
      return () => {}
    },
    commit: (...a: unknown[]) => commit(...a),
    watchSession: () => () => {},
    watchRole: () => () => {},
    watchSettings: () => () => {},
    watchReports: () => () => {},
    signIn: async () => {},
    signOut: async () => {},
  },
}))

const { useStore, startSync } = await import('./store')
const { starterSnapshot } = await import('./starter')
const DANA = { uid: 'u-dana', name: 'Dana', email: 'dana@lab.test', photoURL: '' }
const feed = (over: Partial<Feed> = {}): Feed => ({ db: starterSnapshot(), activity: [], fromCache: false, ...over })

beforeEach(() => {
  commit.mockReset()
  mem.clear()
  subscribedAs = []
  useStore.setState({ db: starterSnapshot(), status: 'online', saving: 0, toast: null, user: DANA, role: 'member', roleKnown: true, authOpen: false })
})

describe('store sync', () => {
  it('shows what the backend sends, and resubscribes when someone signs in or out', () => {
    useStore.setState({ user: null })
    const stop = startSync()
    push(feed({ activity: [{ id: 'a', at: 'x', uid: 'u', who: 'Ann', action: 'create', entity: 'items', entityId: 'i', name: 'N', details: '', private: false, owner: '' }] }))
    expect(useStore.getState().status).toBe('online')
    expect(useStore.getState().activity).toHaveLength(1)
    useStore.setState({ user: DANA })
    expect(subscribedAs).toEqual([null, 'u-dana'])
    stop()
  })

  it('is read-only while only a cached copy is available', async () => {
    const stop = startSync()
    useStore.setState({ status: 'offline' })
    expect(await useStore.getState().mutate({ type: 'adjust', id: 'ex-1', delta: 1 })).toBe(false)
    expect(commit).not.toHaveBeenCalled()
    expect(useStore.getState().toast?.text).toMatch(/Offline/)
    stop()
  })

  it('applies a change at once, then keeps what was saved', async () => {
    const saved = starterSnapshot()
    saved.items[0].quantity = 42
    let seenOptimistic = -1
    commit.mockImplementation(async () => {
      seenOptimistic = useStore.getState().db.items[0].quantity
      return saved
    })
    expect(await useStore.getState().mutate({ type: 'adjust', id: 'ex-1', delta: 1 })).toBe(true)
    expect(seenOptimistic).toBe(starterSnapshot().items[0].quantity + 1)
    expect(useStore.getState().db.items[0].quantity).toBe(42)
    expect(commit.mock.calls[0][1]).toEqual(DANA)
  })

  it('holds back live updates during a save and applies the latest afterwards', async () => {
    const stop = startSync()
    push(feed())
    const later = starterSnapshot()
    later.items[0].name = 'Renamed elsewhere'
    commit.mockImplementation(async () => {
      push(feed({ db: later }))
      expect(useStore.getState().db.items[0].name).toBe('Glycine')
      return starterSnapshot()
    })
    await useStore.getState().mutate({ type: 'adjust', id: 'ex-1', delta: 1 })
    expect(useStore.getState().db.items[0].name).toBe('Renamed elsewhere')
    stop()
  })

  it('on a conflict rolls back and tells the user', async () => {
    commit.mockRejectedValue(new OpError('conflict', 'x'))
    const before = useStore.getState().db.items[0].quantity
    expect(await useStore.getState().mutate({ type: 'adjust', id: 'ex-1', delta: 1 })).toBe(false)
    expect(useStore.getState().db.items[0].quantity).toBe(before)
    expect(useStore.getState().toast?.text).toMatch(/Someone else/)
  })

  it('asks to sign in first, and does nothing if that is cancelled', async () => {
    useStore.setState({ user: null })
    const pending = useStore.getState().mutate({ type: 'adjust', id: 'ex-1', delta: 1 })
    expect(useStore.getState().authOpen).toBe(true)
    useStore.getState().cancelAuth()
    expect(await pending).toBe(false)
    expect(commit).not.toHaveBeenCalled()
  })

  it('explains, instead of trying, when the signed-in person is not a member', async () => {
    useStore.setState({ role: null })
    expect(await useStore.getState().mutate({ type: 'adjust', id: 'ex-1', delta: 1 })).toBe(false)
    expect(commit).not.toHaveBeenCalled()
    expect(useStore.getState().toast?.text).toMatch(/members list/)
  })

  it('leaves loading the starter layout to admins', async () => {
    expect(await useStore.getState().mutate({ type: 'loadStarter', data: starterSnapshot() })).toBe(false)
    expect(useStore.getState().toast?.text).toMatch(/admin/)
  })
})
