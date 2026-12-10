import { describe, expect, it } from 'vitest'
import { standInBackend, type Feed } from './backend'
import { fromDocs, runOp, toDocs, visiblePaths } from './bundles'
import { OpError, type Op } from './ops'
import { starterSnapshot } from './starter'
import { emptySnapshot, type Snapshot } from './types'

// People as the stand-in's test sign-in creates them.
const DANA = { uid: 'standin:dana@lab.test', name: 'Dana', email: 'dana@lab.test', photoURL: '' }
const ARI = { uid: 'standin:ari@lab.test', name: 'Ari', email: 'ari@lab.test', photoURL: '' }
const NOW = '2026-12-10T09:00:00.000Z'
const byId = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id))
const sorted = (db: Snapshot) => Object.fromEntries(Object.entries(db).map(([k, v]) => [k, byId(v as { id: string }[])]))

describe('bundling', () => {
  it('stores the lab in about one document per room and per cabinet with items', () => {
    const db = starterSnapshot()
    const paths = [...toDocs(db).keys()]
    const rooms = paths.filter((p) => p.startsWith('rooms/'))
    const shelves = paths.filter((p) => p.startsWith('shelves/'))
    expect(rooms.length).toBe(db.rooms.filter((r) => !r.partOf).length)
    const unitsWithItems = new Set(db.items.map((i) => db.sections.find((s) => s.id === i.sectionId)!.unitId))
    expect(shelves.length).toBe(unitsWithItems.size)
  })

  it('reads back exactly what it stored', () => {
    const db = starterSnapshot()
    expect(sorted(fromDocs(toDocs(db)))).toEqual(sorted(db))
  })

  it('keeps private items in their owner\'s document, hidden from everyone else', () => {
    const db = starterSnapshot()
    db.items.push({ ...db.items[0], id: 'mine', private: true, owner: 'u-dana' })
    const docs = toDocs(db)
    expect(docs.get('private/u-dana')?.items).toHaveLength(1)
    expect(visiblePaths(docs.keys(), 'u-ari')).not.toContain('private/u-dana')
    expect(visiblePaths(docs.keys(), null)).not.toContain('private/u-dana')
    expect(visiblePaths(docs.keys(), 'u-dana')).toContain('private/u-dana')
  })
})

/** A stand-in with the starter loaded, and a way to see it as a given person. */
async function lab() {
  const backend = standInBackend(null, 0)
  await backend.signIn({ name: 'Dana', email: DANA.email }) // first to sign in: admin
  await backend.saveMember({ email: ARI.email, name: 'Ari', role: 'member', addedBy: 'Dana', addedAt: NOW }, DANA)
  await backend.commit({ type: 'loadStarter', data: starterSnapshot() }, DANA, emptySnapshot())
  const view = (uid: string | null) =>
    new Promise<Feed>((resolve) => {
      const stop = backend.subscribe(uid, (f) => {
        stop()
        resolve(f)
      }, () => {})
    })
  const save = async (op: Op, actor = DANA, local?: Snapshot) =>
    backend.commit(op, actor, local ?? (await view(actor.uid)).db)
  return { backend, view, save }
}

describe('saving through the stand-in (same path as Firestore)', () => {
  it('two people using some at the same moment are both counted', async () => {
    const { view, save } = await lab()
    const start = (await view(null)).db
    await save({ type: 'use', id: 'ex-1', amount: 0.5 }, DANA, start)
    await save({ type: 'use', id: 'ex-1', amount: 0.5 }, ARI, start) // Ari's copy is out of date
    expect((await view(null)).db.items.find((i) => i.id === 'ex-1')!.quantity).toBe(1)
  })

  it('refuses an edit made on an out-of-date copy', async () => {
    const { view, save } = await lab()
    const start = (await view(null)).db
    const unit = start.units.find((u) => u.id === 'amino-acids')!
    await save({ type: 'upsert', entity: 'units', record: { ...unit, name: 'Dana\'s name' } }, DANA, start)
    await expect(save({ type: 'upsert', entity: 'units', record: { ...unit, name: 'Ari\'s name' } }, ARI, start)).rejects.toMatchObject({ code: 'conflict' })
  })

  it('writes nothing and asks for a retry when a change touches a document it did not read', async () => {
    const db = starterSnapshot()
    const writes: string[] = []
    const tx = { get: async () => null, set: (p: string) => void writes.push(p), delete: (p: string) => void writes.push(p), addActivity: () => {} }
    const out = await runOp(tx, { type: 'use', id: 'ex-1', amount: 1 }, DANA, db, NOW, [])
    expect(out).toEqual({ ok: false, retry: ['shelves/amino-acids'] })
    expect(writes).toEqual([])
  })

  it('moves an item from one cabinet\'s document to the other\'s', async () => {
    const { view, save } = await lab()
    const moved = await save({ type: 'upsert', entity: 'items', record: { id: 'ex-1', sectionId: 'salts-buffers-s1', version: 1 } })
    expect(moved.items.find((i) => i.id === 'ex-1')!.sectionId).toBe('salts-buffers-s1')
    const shelves = toDocs((await view(null)).db)
    expect((shelves.get('shelves/salts-buffers')!.items as { id: string }[]).some((i) => i.id === 'ex-1')).toBe(true)
    expect((shelves.get('shelves/amino-acids')!.items as { id: string }[]).some((i) => i.id === 'ex-1')).toBe(false)
  })

  it('private items and their changes are seen only by the owner', async () => {
    const { view, save } = await lab()
    await save({ type: 'upsert', entity: 'items', record: { id: 'p1', kind: 'product', name: 'Compound 7', private: true, sectionId: 'amino-acids-s1' } })
    await save({ type: 'use', id: 'p1', amount: 1 })
    const dana = await view(DANA.uid)
    const ari = await view(ARI.uid)
    const anon = await view(null)
    expect(dana.db.items.some((i) => i.id === 'p1')).toBe(true)
    expect(ari.db.items.some((i) => i.id === 'p1')).toBe(false)
    expect(anon.db.items.some((i) => i.id === 'p1')).toBe(false)
    expect(dana.activity.filter((a) => a.entityId === 'p1').map((a) => a.action)).toEqual(['use', 'create'])
    expect(ari.activity.some((a) => a.entityId === 'p1')).toBe(false)
  })

  it('nobody can change someone else\'s private item', async () => {
    const { backend, view, save } = await lab()
    await save({ type: 'upsert', entity: 'items', record: { id: 'p1', name: 'Mine', private: true } })
    const danaView = (await view('u-dana')).db
    await expect(backend.commit({ type: 'use', id: 'p1', amount: 1 }, ARI, danaView)).rejects.toBeInstanceOf(OpError)
  })

  it('records who did what in the public feed, newest first', async () => {
    const { view, save } = await lab()
    await save({ type: 'use', id: 'ex-1', amount: 1 })
    await save({ type: 'upsert', entity: 'reorder', record: { id: 'r1', name: 'Glycine' } }, ARI)
    const feed = (await view(null)).activity
    expect(feed.slice(0, 3).map((a) => [a.who, a.action, a.name])).toEqual([
      ['Ari', 'create', 'Glycine'],
      ['Dana', 'use', 'Glycine'],
      ['Dana', 'loadStarter', ''],
    ])
  })

  it('cleans up: a cabinet emptied of items leaves no empty document behind', async () => {
    const { view, save } = await lab()
    await save({ type: 'delete', entity: 'items', id: 'ex-15' }) // Sample rack A, alone in the CryoCube
    expect(toDocs((await view(null)).db).has('shelves/cryocube')).toBe(false)
  })
})
