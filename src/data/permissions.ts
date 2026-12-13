// Who may do what. The app checks these to explain a refusal up front; Firebase enforces the same
// rules on its side (firestore.rules), so a modified copy of the app cannot get around them.
//
//   anyone with the link   reads the map, lab items, reorder list and change feed
//   signed-in member       changes lab data; adds, uses and edits their own private items
//   admin                  also manages the members list and loads the starter layout
import type { Op } from './ops'
import type { Actor, LabSettings, Photo, Report } from './types'

export type Role = 'admin' | 'member'

export interface Member {
  /** Lower-case email of the Google account; also the document id (members/{email}). */
  email: string
  name: string
  role: Role
  addedBy: string
  addedAt: string
}

/** The signed-in person. */
export interface Session extends Actor {
  email: string
  photoURL: string
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase()
export const isEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

/** Why `role` may not run `op`, or null if it may. */
export function opProblem(role: Role | null, op: Op): string | null {
  if (!role) return "You're signed in, but not on the lab's members list yet. Ask an admin to add you."
  if (op.type === 'loadStarter' && role !== 'admin') return 'Only an admin can load the starter layout.'
  return null
}

export type MemberChange = { type: 'set'; member: Member } | { type: 'remove'; email: string }

/** Why an admin may not make this change to the members list, or null if they may. */
export function memberChangeProblem(members: Member[], change: MemberChange): string | null {
  const admins = members.filter((m) => m.role === 'admin').map((m) => m.email)
  if (change.type === 'set') {
    if (!isEmail(change.member.email)) return 'Enter a full email address.'
    const demoting = admins.includes(change.member.email) && change.member.role !== 'admin'
    if (demoting && admins.length === 1) return 'The lab needs at least one admin. Make someone else admin first.'
    return null
  }
  if (admins.includes(change.email) && admins.length === 1) return 'The lab needs at least one admin. Make someone else admin first.'
  if (!members.some((m) => m.email === change.email)) return 'Not on the list anymore.'
  return null
}

/** Members list in the order it is shown: admins first, then by name. */
export const sortMembers = (members: Member[]) =>
  [...members].sort((a, b) => (a.role === b.role ? (a.name || a.email).localeCompare(b.name || b.email) : a.role === 'admin' ? -1 : 1))

export const MAX_PHOTO_CHARS = 400_000

/** Why this photo change is not allowed (`before` = what is stored now, `after` = null to delete), or null. */
export function photoProblem(role: Role | null, uid: string, before: Photo | null, after: Photo | null): string | null {
  if (!role) return 'Only lab members can add or change photos.'
  if (before?.private && before.owner !== uid) return "That is someone else's private photo."
  if (after?.private && after.owner !== uid) return 'A private photo belongs to the person it is private to.'
  if (after && after.data.length > MAX_PHOTO_CHARS) return 'The photo is too large.'
  return null
}

/** Why these settings may not be saved, or null if they may. */
export function settingsProblem(role: Role | null, s: LabSettings, builtIn: string[]): string | null {
  if (role !== 'admin') return 'Only an admin can change the settings.'
  if (!Number.isInteger(s.oldMonths) || s.oldMonths < 1 || s.oldMonths > 120) return '“Getting old” must be a whole number of months, from 1 to 120.'
  const names = s.categories.map((c) => c.name.trim().toLowerCase())
  if (names.some((n) => !n)) return 'Every category needs a name.'
  if (s.categories.some((c) => !c.smarts.trim())) return 'Every category needs a SMARTS pattern.'
  if (new Set(names).size !== names.length) return 'Two categories have the same name.'
  const clash = s.categories.find((c) => builtIn.some((b) => b.toLowerCase() === c.name.trim().toLowerCase()))
  if (clash) return `“${clash.name}” is already a built-in category.`
  return null
}

export const MAX_REPORT_TEXT = 2000
export const MAX_REPORT_PHOTO_CHARS = 300_000

/** Why this report change is not allowed (`before` = what is stored now, `after` = null to delete), or null. */
export function reportProblem(role: Role | null, uid: string, before: Report | null, after: Report | null): string | null {
  if (!role) return 'Only lab members can report problems.'
  if (!after) return before && before.reportedByUid !== uid && role !== 'admin' ? 'Only the person who reported it or an admin can delete a report.' : null
  if (!before && after.reportedByUid !== uid) return 'A report is filed in your own name.'
  if (before && (after.reportedByUid !== before.reportedByUid || after.reportedAt !== before.reportedAt)) return 'Who reported it and when stay as they were.'
  if (!after.text.trim()) return 'Write what the problem is.'
  if (after.text.length > MAX_REPORT_TEXT) return 'The description is too long.'
  if (after.photo.length > MAX_REPORT_PHOTO_CHARS) return 'The photo is too large.'
  return null
}
