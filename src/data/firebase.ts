// Firebase backend (Firestore + Google sign-in). Imported lazily by backend.ts only when FIREBASE_CONFIG is set.
import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut as authSignOut } from 'firebase/auth'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  setDoc,
  startAfter,
  type DocumentData,
} from 'firebase/firestore'
import { FIREBASE_CONFIG } from '@/config'
import { commitWith, sortActivity, type Feed } from './backend'
import { fromDocs, type DocData, type Docs } from './bundles'
import { OpError, type Op } from './ops'
import { BUILTIN_CATEGORIES } from '@/lib/categories'
import { memberChangeProblem, normalizeEmail, photoProblem, reportProblem, settingsProblem, type Member, type Role, type Session } from './permissions'
import { DEFAULT_SETTINGS, type ActivityEntry, type LabSettings, type Photo, type Report, type Snapshot } from './types'

export const app = initializeApp(FIREBASE_CONFIG!)
// Local copy in IndexedDB: a reload reads only what changed, and the lab stays readable offline.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  ignoreUndefinedProperties: true,
})

const PUBLIC_ACTIVITY_SHOWN = 100

export function subscribe(uid: string | null, onFeed: (feed: Feed) => void, onError: (error: Error) => void) {
  const docs: Docs = new Map()
  let publicActivity: ActivityEntry[] = []
  const reported = new Set<string>()
  const fromCache = new Map<string, boolean>()
  const sources = ['rooms', 'shelves', 'reorder', 'activity', ...(uid ? ['private'] : [])]

  const emit = () => {
    if (reported.size < sources.length) return // wait until every listener has answered once
    const mine = uid ? ((docs.get('private/' + uid)?.activity as ActivityEntry[] | undefined) ?? []) : []
    onFeed({
      db: fromDocs(docs),
      activity: sortActivity([...publicActivity, ...mine]),
      fromCache: [...fromCache.values()].some(Boolean),
    })
  }
  const fail = (e: Error) => onError(e)

  const stops = (['rooms', 'shelves', 'reorder'] as const).map((name) =>
    onSnapshot(
      collection(db, name),
      { includeMetadataChanges: true },
      (snap) => {
        for (const change of snap.docChanges()) {
          const path = name + '/' + change.doc.id
          if (change.type === 'removed') docs.delete(path)
          else docs.set(path, change.doc.data() as DocData)
        }
        reported.add(name)
        fromCache.set(name, snap.metadata.fromCache)
        emit()
      },
      fail,
    ),
  )
  stops.push(
    onSnapshot(
      query(collection(db, 'activity'), orderBy('at', 'desc'), limit(PUBLIC_ACTIVITY_SHOWN)),
      { includeMetadataChanges: true },
      (snap) => {
        publicActivity = snap.docs.map((d) => ({ ...(d.data() as Omit<ActivityEntry, 'id'>), id: d.id }))
        reported.add('activity')
        fromCache.set('activity', snap.metadata.fromCache)
        emit()
      },
      fail,
    ),
  )
  if (uid) {
    stops.push(
      onSnapshot(
        doc(db, 'private', uid),
        { includeMetadataChanges: true },
        (snap) => {
          if (snap.exists()) docs.set('private/' + uid, snap.data() as DocumentData)
          else docs.delete('private/' + uid)
          reported.add('private')
          fromCache.set('private', snap.metadata.fromCache)
          emit()
        },
        fail,
      ),
    )
  }
  return () => stops.forEach((stop) => stop())
}

export function commit(op: Op, actor: Session, local: Snapshot): Promise<Snapshot> {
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

// ---- Sign-in and members ----

export const auth = getAuth(app)

export function watchSession(onSession: (session: Session | null) => void) {
  return onAuthStateChanged(auth, (u) =>
    onSession(
      u
        ? { uid: u.uid, name: u.displayName || u.email || 'Someone', email: normalizeEmail(u.email ?? ''), photoURL: u.photoURL ?? '' }
        : null,
    ),
  )
}

export async function signIn() {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  await signInWithPopup(auth, provider)
}

export const signOut = () => authSignOut(auth)

export function watchRole(email: string, onRole: (role: Role | null) => void, onError: (e: Error) => void) {
  return onSnapshot(
    doc(db, 'members', normalizeEmail(email)),
    (snap) => onRole(snap.exists() ? ((snap.data() as Member).role === 'admin' ? 'admin' : 'member') : null),
    onError,
  )
}

let latestMembers: Member[] = []

export function watchMembers(onMembers: (members: Member[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    collection(db, 'members'),
    (snap) => {
      latestMembers = snap.docs.map((d) => ({ ...(d.data() as Member), email: d.id }))
      onMembers(latestMembers)
    },
    onError,
  )
}

// The security rules make sure only admins can write here; the app also keeps at least one admin.
export async function saveMember(member: Member, _by: Session) {
  const m = { ...member, email: normalizeEmail(member.email) }
  const problem = memberChangeProblem(latestMembers, { type: 'set', member: m })
  if (problem) throw new OpError('invalid', problem)
  await setDoc(doc(db, 'members', m.email), m)
}

export async function removeMember(email: string, _by: Session) {
  const problem = memberChangeProblem(latestMembers, { type: 'remove', email })
  if (problem) throw new OpError('invalid', problem)
  await deleteDoc(doc(db, 'members', email))
}

// ---- Settings, photos, older activity ----

export function watchSettings(onSettings: (settings: LabSettings) => void, onError: (e: Error) => void) {
  return onSnapshot(doc(db, 'config', 'settings'), (snap) => onSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<LabSettings> | undefined) }), onError)
}

export async function saveSettings(settings: LabSettings, by: Session, role: Role | null) {
  const problem = settingsProblem(role, settings, BUILTIN_CATEGORIES)
  if (problem) throw new OpError('not_allowed', problem)
  await setDoc(doc(db, 'config', 'settings'), { ...settings, updatedBy: by.name, updatedAt: new Date().toISOString() })
}

export async function getPhoto(id: string) {
  try {
    const snap = await getDoc(doc(db, 'photos', id))
    return snap.exists() ? ((snap.data() as Photo).data ?? null) : null
  } catch {
    return null // someone else's private photo: the rules refuse the read
  }
}

export async function savePhoto(photo: Photo, by: Session, role: Role | null) {
  const problem = photoProblem(role, by.uid, null, photo)
  if (problem) throw new OpError('not_allowed', problem)
  const { id, ...data } = photo
  await setDoc(doc(db, 'photos', id), data)
}

export async function deletePhoto(id: string, by: Session, role: Role | null) {
  const problem = photoProblem(role, by.uid, null, null)
  if (problem) throw new OpError('not_allowed', problem)
  await deleteDoc(doc(db, 'photos', id))
}

export async function olderActivity(before: string, count: number) {
  const snap = await getDocs(query(collection(db, 'activity'), orderBy('at', 'desc'), startAfter(before), limit(count)))
  return snap.docs.map((d) => ({ ...(d.data() as Omit<ActivityEntry, 'id'>), id: d.id }))
}

// ---- Problem reports (members only) ----

let latestReports = new Map<string, Report>()

export function watchReports(onReports: (reports: Report[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    collection(db, 'reports'),
    (snap) => {
      latestReports = new Map(snap.docs.map((d) => [d.id, { ...(d.data() as Report), id: d.id }]))
      onReports([...latestReports.values()])
    },
    onError,
  )
}

export async function saveReport(report: Report, by: Session, role: Role | null) {
  const problem = reportProblem(role, by.uid, latestReports.get(report.id) ?? null, report)
  if (problem) throw new OpError('not_allowed', problem)
  const { id, ...data } = report
  await setDoc(doc(db, 'reports', id), data)
}

export async function deleteReport(id: string, by: Session, role: Role | null) {
  const problem = reportProblem(role, by.uid, latestReports.get(id) ?? null, null)
  if (problem) throw new OpError('not_allowed', problem)
  await deleteDoc(doc(db, 'reports', id))
}
