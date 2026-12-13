// Problem reports: labels, ordering, where-text, and saving through the backend.
import { backend } from '@/data/backend'
import { newId } from '@/data/ops'
import { useStore } from '@/data/store'
import type { Report, ReportKind, ReportStatus, ReportUrgency, Snapshot } from '@/data/types'

export const REPORT_KINDS: { value: ReportKind; label: string; hint: string }[] = [
  { value: 'equipment', label: 'Broken equipment', hint: 'An instrument, fridge, hood, balance… not working' },
  { value: 'safety', label: 'Spill or safety', hint: 'A spill, leak, smell, broken glass, missing safety gear' },
  { value: 'missing', label: 'Missing or empty', hint: 'Something used up or not where it should be' },
  { value: 'misplaced', label: 'Wrong place or label', hint: 'Stored in the wrong spot, or labelled wrong' },
  { value: 'cleaning', label: 'Cleaning or mess', hint: 'Dirty glassware, a cluttered bench, full waste' },
  { value: 'app', label: 'Problem with this app', hint: 'Something in this app is wrong or not working' },
  { value: 'other', label: 'Something else', hint: '' },
]
export const KIND_TEXT = Object.fromEntries(REPORT_KINDS.map((k) => [k.value, k.label])) as Record<ReportKind, string>

export const URGENCY: { value: ReportUrgency; label: string }[] = [
  { value: 'later', label: 'Can wait' },
  { value: 'soon', label: 'Soon' },
  { value: 'urgent', label: 'Urgent / safety' },
]
export const URGENCY_TEXT = Object.fromEntries(URGENCY.map((u) => [u.value, u.label])) as Record<ReportUrgency, string>

export const STATUS_TEXT: Record<ReportStatus, string> = { open: 'Open', working: 'In progress', fixed: 'Fixed' }

const URGENCY_RANK: Record<ReportUrgency, number> = { urgent: 0, soon: 1, later: 2 }

/** Open and in-progress reports: most urgent first, then newest. Fixed ones: most recently fixed first. */
export function sortReports(list: Report[]) {
  return [...list].sort((a, b) => {
    if (a.status === 'fixed' && b.status === 'fixed') return b.fixedAt.localeCompare(a.fixedAt)
    if ((a.status === 'fixed') !== (b.status === 'fixed')) return a.status === 'fixed' ? 1 : -1
    return URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency] || b.reportedAt.localeCompare(a.reportedAt)
  })
}

export const isOpen = (r: Report) => r.status !== 'fixed'

/** Where the problem is, as names: room › cabinet › shelf, plus the "where exactly" note. */
export function placeParts(db: Snapshot, r: Pick<Report, 'roomId' | 'unitId' | 'sectionId'>) {
  const section = db.sections.find((s) => s.id === r.sectionId)
  const unit = db.units.find((u) => u.id === (section?.unitId || r.unitId))
  const piece = db.rooms.find((x) => x.id === (unit?.roomId || r.roomId))
  const room = piece?.partOf ? db.rooms.find((x) => x.id === piece.partOf) ?? piece : piece
  return { room, unit, section }
}

export function placeText(db: Snapshot, r: Report) {
  const { room, unit, section } = placeParts(db, r)
  const path = [room?.name, unit?.name, section?.label].filter(Boolean).join(' › ')
  return [path, r.spot.trim()].filter(Boolean).join(' · ')
}

/** A fresh report filed by the signed-in person. */
export function draftReport(fields: Partial<Report> = {}): Report {
  const { user } = useStore.getState()
  const now = new Date().toISOString()
  return {
    id: newId('report'),
    kind: 'equipment',
    urgency: 'soon',
    status: 'open',
    text: '',
    roomId: '',
    unitId: '',
    sectionId: '',
    spot: '',
    itemId: '',
    photo: '',
    page: '',
    device: '',
    reportedBy: user?.name ?? '',
    reportedByUid: user?.uid ?? '',
    reportedAt: now,
    takenBy: '',
    takenAt: '',
    fixedBy: '',
    fixedAt: '',
    fixNote: '',
    updatedAt: now,
    ...fields,
  }
}

/** A short description of the browser and device, for app problems. */
export function deviceText(ua = globalThis.navigator?.userAgent ?? '', width = globalThis.innerWidth ?? 0) {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  return [browser, os && `on ${os}`, width ? `· ${width}px wide` : ''].filter(Boolean).join(' ')
}

/** Status changes: who is on it, who fixed it and how. */
export function withStatus(r: Report, status: ReportStatus, who: string, note = ''): Report {
  const now = new Date().toISOString()
  if (status === 'working') return { ...r, status, takenBy: who, takenAt: now, updatedAt: now }
  if (status === 'fixed') return { ...r, status, fixedBy: who, fixedAt: now, fixNote: note.trim(), updatedAt: now }
  return { ...r, status: 'open', takenBy: '', takenAt: '', fixedBy: '', fixedAt: '', fixNote: '', updatedAt: now }
}

export async function saveReport(report: Report) {
  const { user, role } = useStore.getState()
  if (!user) throw new Error('Sign in to report a problem.')
  await backend.saveReport(report, user, role)
}

export async function deleteReport(id: string) {
  const { user, role } = useStore.getState()
  if (!user) throw new Error('Sign in first.')
  await backend.deleteReport(id, user, role)
}
