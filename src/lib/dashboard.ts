// What the Home page shows, worked out from the data alone (so it can be tested without a browser).
import type { ActivityEntry, Item, ReorderRequest, Snapshot } from '@/data/types'
import { isExpired, isLow, isOld } from './items'

const DAY = 86_400_000

export interface OldItem {
  item: Item
  /** 'expired' = past its expiry date; 'old' = opened more than N months ago. */
  why: 'expired' | 'old'
}

export interface MemberActivity {
  uid: string
  who: string
  changes: number
}

export interface Dashboard {
  reagents: number
  products: number
  storageUnits: number
  rooms: number
  lowStock: Item[]
  gettingOld: OldItem[]
  noLocation: Item[]
  newThisWeek: Item[]
  reorder: ReorderRequest[]
  reorderNeeded: number
  mine: Item[]
  recent: ActivityEntry[]
  labActivity: MemberActivity[]
}

const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, undefined, { numeric: true })

export function dashboard(db: Snapshot, activity: ActivityEntry[], opts: { today: string; now: number; uid: string | null; oldMonths: number }): Dashboard {
  const { today, now, uid, oldMonths } = opts
  const sections = new Set(db.sections.map((s) => s.id))
  const items = db.items

  const gettingOld: OldItem[] = [
    ...items.filter((i) => isExpired(i, today)).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt)).map((item) => ({ item, why: 'expired' as const })),
    ...items
      .filter((i) => !isExpired(i, today) && isOld(i, oldMonths, today))
      .sort((a, b) => a.openedAt.localeCompare(b.openedAt))
      .map((item) => ({ item, why: 'old' as const })),
  ]

  const open = db.reorder.filter((r) => r.status !== 'arrived')
  const reorder = [...open].sort((a, b) => (a.status === b.status ? b.requestedAt.localeCompare(a.requestedAt) : a.status === 'needed' ? -1 : 1))

  // Changes per person over the last 30 days (loading the examples is not counted).
  const since = new Date(now - 30 * DAY).toISOString()
  const perMember = new Map<string, MemberActivity>()
  for (const a of activity) {
    if (a.at < since || a.action === 'loadStarter' || !a.uid) continue
    const m = perMember.get(a.uid) ?? { uid: a.uid, who: a.who || 'Someone', changes: 0 }
    m.changes++
    perMember.set(a.uid, m)
  }

  return {
    reagents: items.filter((i) => i.kind === 'reagent').length,
    products: items.filter((i) => i.kind === 'product').length,
    // Places that hold things: storage units with at least one shelf or drawer.
    storageUnits: new Set(db.sections.map((s) => s.unitId)).size,
    rooms: db.rooms.filter((r) => !r.partOf).length,
    lowStock: items.filter(isLow).sort((a, b) => a.quantity / a.minQuantity - b.quantity / b.minQuantity || byName(a, b)),
    gettingOld,
    noLocation: items.filter((i) => !sections.has(i.sectionId)).sort(byName),
    newThisWeek: items
      .filter((i) => !i.isExample && i.createdAt && Date.parse(i.createdAt) > now - 7 * DAY)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    reorder,
    reorderNeeded: open.filter((r) => r.status === 'needed').length,
    mine: uid ? items.filter((i) => i.private && i.owner === uid).sort(byName) : [],
    recent: activity.filter((a) => a.entity === 'items').slice(0, 8),
    labActivity: [...perMember.values()].sort((a, b) => b.changes - a.changes || a.who.localeCompare(b.who)),
  }
}

export interface ChecklistStep {
  id: string
  label: string
  done: boolean
  to: string
}

/** The getting-started list: each step is done once the data shows it happened. */
export function gettingStarted(db: Snapshot, signedIn: boolean): ChecklistStep[] {
  const real = db.items.filter((i) => !i.isExample)
  return [
    { id: 'sign-in', label: 'Sign in with your lab Google account', done: signedIn, to: '' },
    { id: 'add', label: 'Add your first reagent or product', done: real.length > 0, to: '/reagents/new' },
    { id: 'structure', label: 'Give an item its structure (draw, paste or PubChem)', done: real.some((i) => i.smiles), to: '/reagents' },
    { id: 'place', label: 'Put an item on a shelf (pick it on the map)', done: real.some((i) => i.sectionId), to: '/reagents' },
    { id: 'reorder', label: 'Add something to the reorder list', done: db.reorder.length > 0, to: '/reorder?new=1' },
  ]
}

export interface LabelCount {
  name: string
  reagents: number
  products: number
}

/** Every project and tag in use, with how many reagents and products have it; most used first. */
export function projectsAndTags(items: Item[]): { projects: LabelCount[]; tags: LabelCount[] } {
  const count = (names: (i: Item) => string[]) => {
    const m = new Map<string, LabelCount>()
    for (const i of items)
      for (const raw of new Set(names(i))) {
        const name = raw.trim()
        if (!name) continue
        const c = m.get(name) ?? { name, reagents: 0, products: 0 }
        if (i.kind === 'reagent') c.reagents++
        else c.products++
        m.set(name, c)
      }
    return [...m.values()].sort((a, b) => b.reagents + b.products - (a.reagents + a.products) || a.name.localeCompare(b.name))
  }
  return { projects: count((i) => [i.project]), tags: count((i) => i.tags) }
}
