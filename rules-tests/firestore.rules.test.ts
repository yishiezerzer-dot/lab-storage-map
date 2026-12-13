// Tests firestore.rules in the Firestore emulator: npm run test:rules (needs Java).
// Several tests save through the app's own code (commitWith + runOp), so they check that the rules
// allow exactly what the app writes, and refuse the rest.
import { readFileSync } from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, runTransaction, setDoc, updateDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { commitWith } from '@/data/backend'
import { toDocs, type DocData } from '@/data/bundles'
import type { Op } from '@/data/ops'
import type { Session } from '@/data/permissions'
import { starterSnapshot } from '@/data/starter'
import type { Snapshot } from '@/data/types'

let env: RulesTestEnvironment

const person = (key: string, email: string): Session => ({ uid: 'uid-' + key, name: key, email, photoURL: '' })
const ADMIN = person('admin', 'admin@lab.test')
const ANA = person('ana', 'ana@lab.test')
const BEN = person('ben', 'ben@lab.test')
const STRANGER = person('stranger', 'stranger@lab.test')

const as = (p: Session, verified = true, email = p.email): RulesTestContext =>
  env.authenticatedContext(p.uid, { email, email_verified: verified, name: p.name })
const anon = () => env.unauthenticatedContext()
const settings = (oldMonths: number) => ({ oldMonths, categories: [{ name: 'Thiol', smarts: '[SX2H]' }], updatedBy: 'admin', updatedAt: '' })
const photo = (owner: Session, isPrivate: boolean) => ({ itemId: 'ex-1', data: 'data:image/jpeg;base64,AAAA', private: isPrivate, owner: owner.uid })
const fs = (ctx: RulesTestContext) => ctx.firestore() as unknown as Firestore

/** Saves an op exactly the way the app does, as the given signed-in person. */
function commitAs(ctx: RulesTestContext, op: Op, actor: Session, local: Snapshot = starterSnapshot()) {
  const db = fs(ctx)
  return commitWith(
    (fn) =>
      runTransaction(db, (t) =>
        fn({
          get: async (path) => {
            const snap = await t.get(doc(db, path))
            return snap.exists() ? (snap.data() as DocData) : null
          },
          set: (path, data) => void t.set(doc(db, path), data),
          delete: (path) => void t.delete(doc(db, path)),
          addActivity: (entry) => void t.set(doc(collection(db, 'activity')), entry),
        }),
      ),
    op,
    actor,
    local,
  )
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-lab-storage',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  })
})
afterAll(() => env?.cleanup())

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = fs(ctx)
    for (const [path, data] of toDocs(starterSnapshot())) await setDoc(doc(db, path), data)
    await setDoc(doc(db, 'members', ADMIN.email), { email: ADMIN.email, name: 'admin', role: 'admin', addedBy: 'console', addedAt: '' })
    await setDoc(doc(db, 'members', ANA.email), { email: ANA.email, name: 'ana', role: 'member', addedBy: 'admin', addedAt: '' })
    await setDoc(doc(db, 'members', BEN.email), { email: BEN.email, name: 'ben', role: 'member', addedBy: 'admin', addedAt: '' })
    await setDoc(doc(db, 'activity', 'a1'), { at: '2026-12-01', uid: ADMIN.uid, who: 'admin', action: 'loadStarter', private: false })
    await setDoc(doc(db, 'config', 'settings'), settings(12))
  })
})

describe('anyone with the link', () => {
  it('reads the layout, lab items, reorder list, change feed and settings', async () => {
    const db = fs(anon())
    await assertSucceeds(getDocs(collection(db, 'rooms')))
    await assertSucceeds(getDocs(collection(db, 'shelves')))
    await assertSucceeds(getDocs(collection(db, 'reorder')))
    await assertSucceeds(getDocs(collection(db, 'activity')))
    await assertSucceeds(getDoc(doc(db, 'config', 'settings')))
  })

  it('cannot change anything, see the members list or anyone\'s private items', async () => {
    const db = fs(anon())
    await assertFails(setDoc(doc(db, 'shelves', 'amino-acids'), { items: [] }))
    await assertFails(setDoc(doc(db, 'reorder', 'r1'), { name: 'x' }))
    await assertFails(getDocs(collection(db, 'members')))
    await assertFails(getDoc(doc(db, 'private', ANA.uid)))
  })
})

describe('signed in but not on the members list', () => {
  it('can look up their own (missing) entry, but changes are refused', async () => {
    const ctx = as(STRANGER)
    await assertSucceeds(getDoc(doc(fs(ctx), 'members', STRANGER.email)))
    await expect(commitAs(ctx, { type: 'use', id: 'ex-1', amount: 1 }, STRANGER)).rejects.toThrow()
  })

  it('an unverified email on the list does not count', async () => {
    await expect(commitAs(as(ANA, false), { type: 'use', id: 'ex-1', amount: 1 }, ANA)).rejects.toThrow()
  })
})

describe('members', () => {
  it('save changes the way the app does, including the change feed line', async () => {
    const after = await commitAs(as(ANA), { type: 'use', id: 'ex-1', amount: 1 }, ANA)
    expect(after.items.find((i) => i.id === 'ex-1')!.quantity).toBe(1)
    const feed = await getDocs(collection(fs(anon()), 'activity'))
    expect(feed.docs.some((d) => d.data().action === 'use' && d.data().uid === ANA.uid)).toBe(true)
  })

  it('edit the layout and the reorder list, and move items between cabinets', async () => {
    const ctx = as(ANA)
    const unit = starterSnapshot().units.find((u) => u.id === 'amino-acids')!
    await commitAs(ctx, { type: 'upsert', entity: 'units', record: { ...unit, name: 'Renamed' } }, ANA)
    await commitAs(ctx, { type: 'upsert', entity: 'reorder', record: { id: 'r1', name: 'Glycine' } }, ANA)
    await commitAs(ctx, { type: 'upsert', entity: 'items', record: { id: 'ex-1', sectionId: 'salts-buffers-s1', version: 1 } }, ANA)
  })

  it('are matched by email whatever its capitals', async () => {
    await commitAs(as(ANA, true, 'Ana@Lab.TEST'), { type: 'use', id: 'ex-1', amount: 1 }, ANA)
  })

  it('cannot write extra fields into the bundled documents', async () => {
    await assertFails(setDoc(doc(fs(as(ANA)), 'shelves', 'amino-acids'), { items: [], note: 'x' }))
    await assertFails(setDoc(doc(fs(as(ANA)), 'rooms', 'main-lab'), { rooms: [], units: [], sections: [], extra: 1 }))
  })

  it('add change-feed lines only in their own name, never private ones, and never edit or delete them', async () => {
    const db = fs(as(ANA))
    const line = { at: 'now', uid: ANA.uid, who: 'ana', action: 'use', private: false }
    await assertSucceeds(setDoc(doc(db, 'activity', 'mine'), line))
    await assertFails(setDoc(doc(db, 'activity', 'forged'), { ...line, uid: BEN.uid }))
    await assertFails(setDoc(doc(db, 'activity', 'secret'), { ...line, private: true }))
    await assertFails(updateDoc(doc(db, 'activity', 'a1'), { who: 'someone else' }))
    await assertFails(deleteDoc(doc(db, 'activity', 'a1')))
  })

  it('cannot see or change the members list, or the settings', async () => {
    const db = fs(as(ANA))
    await assertSucceeds(getDoc(doc(db, 'members', ANA.email)))
    await assertFails(getDoc(doc(db, 'members', BEN.email)))
    await assertFails(getDocs(collection(db, 'members')))
    await assertFails(setDoc(doc(db, 'members', STRANGER.email), { role: 'admin' }))
    await assertFails(updateDoc(doc(db, 'members', ANA.email), { role: 'admin' }))
    await assertFails(setDoc(doc(db, 'config', 'settings'), settings(1)))
  })
})

describe('private items', () => {
  it('the owner saves them the app\'s way; nobody else can read them', async () => {
    const op: Op = { type: 'upsert', entity: 'items', record: { id: 'p1', kind: 'product', name: 'Compound 7', private: true, sectionId: 'amino-acids-s1' } }
    await commitAs(as(ANA), op, ANA)
    await assertSucceeds(getDoc(doc(fs(as(ANA)), 'private', ANA.uid)))
    await assertFails(getDoc(doc(fs(as(BEN)), 'private', ANA.uid)))
    await assertFails(getDoc(doc(fs(as(ADMIN)), 'private', ANA.uid)))
    await assertFails(getDoc(doc(fs(anon()), 'private', ANA.uid)))
    // Nothing about it reached the public feed.
    const feed = await getDocs(collection(fs(anon()), 'activity'))
    expect(feed.docs.some((d) => d.data().entityId === 'p1')).toBe(false)
  })

  it('nobody writes into someone else\'s private document', async () => {
    await assertFails(setDoc(doc(fs(as(BEN)), 'private', ANA.uid), { items: [], activity: [] }))
  })
})

describe('photos', () => {
  it('a lab photo: anyone sees it, members add and change it', async () => {
    await assertSucceeds(setDoc(doc(fs(as(ANA)), 'photos', 'ph1'), photo(ANA, false)))
    await assertSucceeds(getDoc(doc(fs(anon()), 'photos', 'ph1')))
    await assertSucceeds(setDoc(doc(fs(as(BEN)), 'photos', 'ph1'), photo(BEN, false)))
    await assertFails(setDoc(doc(fs(as(STRANGER)), 'photos', 'ph2'), photo(STRANGER, false)))
    await assertFails(setDoc(doc(fs(anon()), 'photos', 'ph2'), photo(ANA, false)))
  })

  it("a private photo is the owner's alone", async () => {
    await assertSucceeds(setDoc(doc(fs(as(ANA)), 'photos', 'ph1'), photo(ANA, true)))
    await assertSucceeds(getDoc(doc(fs(as(ANA)), 'photos', 'ph1')))
    await assertFails(getDoc(doc(fs(as(BEN)), 'photos', 'ph1')))
    await assertFails(getDoc(doc(fs(anon()), 'photos', 'ph1')))
    await assertFails(setDoc(doc(fs(as(BEN)), 'photos', 'ph1'), photo(BEN, false)))
    await assertFails(deleteDoc(doc(fs(as(BEN)), 'photos', 'ph1')))
    // Nobody makes a photo private in someone else's name.
    await assertFails(setDoc(doc(fs(as(BEN)), 'photos', 'ph2'), photo(ANA, true)))
    await assertSucceeds(deleteDoc(doc(fs(as(ANA)), 'photos', 'ph1')))
  })

  it('refuses extra fields and oversized pictures', async () => {
    await assertFails(setDoc(doc(fs(as(ANA)), 'photos', 'ph1'), { ...photo(ANA, false), extra: 1 }))
    await assertFails(setDoc(doc(fs(as(ANA)), 'photos', 'ph1'), { ...photo(ANA, false), data: 'x'.repeat(400_001) }))
  })
})

describe('admins', () => {
  it('manage the members list and the settings', async () => {
    const db = fs(as(ADMIN))
    await assertSucceeds(getDocs(collection(db, 'members')))
    await assertSucceeds(setDoc(doc(db, 'members', STRANGER.email), { email: STRANGER.email, name: 'stranger', role: 'member', addedBy: 'admin', addedAt: '' }))
    await assertSucceeds(updateDoc(doc(db, 'members', BEN.email), { role: 'admin' }))
    await assertSucceeds(deleteDoc(doc(db, 'members', STRANGER.email)))
    await assertSucceeds(setDoc(doc(db, 'config', 'settings'), settings(6)))
    await assertFails(setDoc(doc(db, 'config', 'settings'), { ...settings(6), extra: true }))
    await assertFails(setDoc(doc(db, 'config', 'other'), settings(6)))
  })

  it('a removed member loses write access at once', async () => {
    await assertSucceeds(deleteDoc(doc(fs(as(ADMIN)), 'members', BEN.email)))
    await expect(commitAs(as(BEN), { type: 'use', id: 'ex-1', amount: 1 }, BEN)).rejects.toThrow()
  })
})

const report = (by: Session, fields: Record<string, unknown> = {}) => ({
  kind: 'equipment', urgency: 'soon', status: 'open', text: 'Balance shows Err 4', roomId: '', unitId: '', sectionId: '', spot: '', itemId: '', photo: '',
  page: '', device: '', reportedBy: by.name, reportedByUid: by.uid, reportedAt: '2026-12-13T10:00:00Z', takenBy: '', takenAt: '', fixedBy: '', fixedAt: '', fixNote: '', updatedAt: '',
  ...fields,
})

describe('problem reports', () => {
  it('are seen and filed by members only, in their own name', async () => {
    await assertFails(getDocs(collection(fs(anon()), 'reports')))
    await assertFails(getDocs(collection(fs(as(STRANGER)), 'reports')))
    await assertSucceeds(getDocs(collection(fs(as(ANA)), 'reports')))
    await assertFails(setDoc(doc(fs(as(STRANGER)), 'reports', 'r1'), report(STRANGER)))
    await assertFails(setDoc(doc(fs(as(ANA)), 'reports', 'r1'), report(BEN)))
    await assertFails(setDoc(doc(fs(as(ANA)), 'reports', 'r1'), report(ANA, { text: '' })))
    await assertFails(setDoc(doc(fs(as(ANA)), 'reports', 'r1'), report(ANA, { extra: 1 })))
    await assertSucceeds(setDoc(doc(fs(as(ANA)), 'reports', 'r1'), report(ANA)))
  })

  it('anyone in the lab moves them along; only the reporter or an admin deletes', async () => {
    await assertSucceeds(setDoc(doc(fs(as(ANA)), 'reports', 'r1'), report(ANA)))
    await assertSucceeds(setDoc(doc(fs(as(BEN)), 'reports', 'r1'), report(ANA, { status: 'working', takenBy: 'ben' })))
    await assertFails(setDoc(doc(fs(as(BEN)), 'reports', 'r1'), report(BEN, { status: 'fixed' })))
    await assertFails(deleteDoc(doc(fs(as(BEN)), 'reports', 'r1')))
    await assertSucceeds(deleteDoc(doc(fs(as(ANA)), 'reports', 'r1')))
    await assertSucceeds(setDoc(doc(fs(as(ANA)), 'reports', 'r2'), report(ANA)))
    await assertSucceeds(deleteDoc(doc(fs(as(ADMIN)), 'reports', 'r2')))
  })
})
