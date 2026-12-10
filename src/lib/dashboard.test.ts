import { describe, expect, it } from 'vitest'
import { starterSnapshot } from '@/data/starter'
import { makeItem, type ActivityEntry, type ReorderRequest } from '@/data/types'
import { dashboard, gettingStarted, projectsAndTags } from './dashboard'

const NOW = Date.parse('2026-12-10T12:00:00Z')
const today = '2026-12-10'
const opts = { today, now: NOW, uid: 'u1', oldMonths: 12 }
const names = (items: { name: string }[]) => items.map((i) => i.name)

const entry = (p: Partial<ActivityEntry>): ActivityEntry => ({
  id: Math.random().toString(36),
  at: '2026-12-09T10:00:00Z',
  uid: 'u1',
  who: 'Dana',
  action: 'update',
  entity: 'items',
  entityId: 'x',
  name: 'X',
  details: '',
  private: false,
  owner: '',
  ...p,
})

const request = (p: Partial<ReorderRequest>): ReorderRequest => ({
  id: Math.random().toString(36),
  name: 'Ethanol',
  itemId: '',
  amount: '',
  note: '',
  status: 'needed',
  requestedBy: 'Dana',
  requestedAt: '2026-12-01T10:00:00Z',
  updatedBy: 'Dana',
  updatedAt: '2026-12-01T10:00:00Z',
  version: 1,
  ...p,
})

function withItems(...extra: Parameters<typeof makeItem>[0][]) {
  const db = starterSnapshot()
  db.items.push(...extra.map(makeItem))
  return db
}

describe('dashboard', () => {
  it('counts reagents, products, storage units and rooms', () => {
    const db = starterSnapshot()
    const d = dashboard(db, [], opts)
    expect(d.reagents + d.products).toBe(db.items.length)
    expect(d.products).toBeGreaterThan(0)
    expect(d.storageUnits).toBe(new Set(db.sections.map((s) => s.unitId)).size)
    expect(d.storageUnits).toBeLessThan(db.units.length) // benches, instruments and empty units are left out
    expect(d.rooms).toBe(db.rooms.filter((r) => !r.partOf).length)
  })

  it('low stock: under the minimum, the emptiest first', () => {
    const db = withItems(
      { id: 'a', name: 'Half', quantity: 5, minQuantity: 10 },
      { id: 'b', name: 'Nearly out', quantity: 1, minQuantity: 10 },
      { id: 'c', name: 'Fine', quantity: 10, minQuantity: 10 },
    )
    const low = names(dashboard(db, [], opts).lowStock)
    expect(low.indexOf('Nearly out')).toBeLessThan(low.indexOf('Half'))
    expect(low).not.toContain('Fine')
  })

  it('getting old: expired first, then opened more than N months ago', () => {
    const db = withItems(
      { id: 'a', name: 'Opened long ago', openedAt: '2025-06-01' },
      { id: 'b', name: 'Expired', expiresAt: '2026-11-30' },
      { id: 'c', name: 'Opened recently', openedAt: '2026-10-01' },
      { id: 'd', name: 'Expires later', expiresAt: '2027-01-01' },
    )
    const old = dashboard(db, [], opts).gettingOld
    expect(old.map((o) => [o.item.name, o.why])).toEqual([
      ['Expired', 'expired'],
      ['Opened long ago', 'old'],
    ])
    expect(dashboard(db, [], { ...opts, oldMonths: 1 }).gettingOld.map((o) => o.item.name)).toContain('Opened recently')
  })

  it('no location: no shelf, or a shelf that no longer exists', () => {
    const db = withItems({ id: 'a', name: 'Nowhere' }, { id: 'b', name: 'Lost', sectionId: 'gone' })
    expect(names(dashboard(db, [], opts).noLocation)).toEqual(['Lost', 'Nowhere'])
  })

  it('new this week leaves out the examples and older items', () => {
    const db = withItems(
      { id: 'a', name: 'Fresh', createdAt: '2026-12-08T09:00:00Z' },
      { id: 'b', name: 'Older', createdAt: '2026-11-20T09:00:00Z' },
      { id: 'c', name: 'Example', createdAt: '2026-12-09T09:00:00Z', isExample: true },
    )
    expect(names(dashboard(db, [], opts).newThisWeek)).toEqual(['Fresh'])
  })

  it('reorder list: open requests, needed before ordered, newest first', () => {
    const db = starterSnapshot()
    db.reorder = [
      request({ name: 'Ordered', status: 'ordered' }),
      request({ name: 'Old need', requestedAt: '2026-11-01T00:00:00Z' }),
      request({ name: 'New need', requestedAt: '2026-12-05T00:00:00Z' }),
      request({ name: 'Arrived', status: 'arrived' }),
    ]
    const d = dashboard(db, [], opts)
    expect(names(d.reorder)).toEqual(['New need', 'Old need', 'Ordered'])
    expect(d.reorderNeeded).toBe(2)
  })

  it('my items are my private ones, and nothing when signed out', () => {
    const db = withItems({ id: 'a', name: 'Mine', private: true, owner: 'u1' }, { id: 'b', name: 'Lab', owner: 'u1' })
    expect(names(dashboard(db, [], opts).mine)).toEqual(['Mine'])
    expect(dashboard(db, [], { ...opts, uid: null }).mine).toEqual([])
  })

  it('recent changes are item changes; lab activity counts the last 30 days per person', () => {
    const activity = [
      entry({ uid: 'u1', who: 'Dana' }),
      entry({ uid: 'u2', who: 'Noa' }),
      entry({ uid: 'u2', who: 'Noa', entity: 'units' }),
      entry({ uid: 'u1', who: 'Dana', at: '2026-10-01T00:00:00Z' }),
      entry({ uid: 'u3', who: 'Admin', action: 'loadStarter', entity: 'all' }),
    ]
    const d = dashboard(starterSnapshot(), activity, opts)
    expect(d.recent).toHaveLength(3)
    expect(d.labActivity).toEqual([
      { uid: 'u2', who: 'Noa', changes: 2 },
      { uid: 'u1', who: 'Dana', changes: 1 },
    ])
  })
})

describe('getting started', () => {
  it('is all to do on the starter layout, and steps tick off from the data', () => {
    const db = starterSnapshot()
    expect(gettingStarted(db, false).filter((s) => s.done)).toEqual([])
    db.items.push(makeItem({ id: 'a', name: 'Real', smiles: 'CCO', sectionId: db.sections[0].id }))
    db.reorder.push(request({}))
    expect(gettingStarted(db, true).every((s) => s.done)).toBe(true)
  })
})

describe('projects and tags', () => {
  it('counts reagents and products per project and tag, most used first', () => {
    const items = [
      makeItem({ id: 'a', kind: 'reagent', project: 'Peptides', tags: ['dry', 'toxic'] }),
      makeItem({ id: 'b', kind: 'product', project: 'Peptides', tags: ['dry', 'dry'] }),
      makeItem({ id: 'c', kind: 'reagent', project: 'Lipids', tags: [] }),
      makeItem({ id: 'd', kind: 'reagent', project: '', tags: [' '] }),
    ]
    const { projects, tags } = projectsAndTags(items)
    expect(projects).toEqual([
      { name: 'Peptides', reagents: 1, products: 1 },
      { name: 'Lipids', reagents: 1, products: 0 },
    ])
    expect(tags).toEqual([
      { name: 'dry', reagents: 1, products: 1 },
      { name: 'toxic', reagents: 1, products: 0 },
    ])
  })
})
