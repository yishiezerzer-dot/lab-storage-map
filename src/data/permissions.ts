// Who may do what. The app checks these to explain a refusal up front; Firebase enforces the same
// rules on its side (firestore.rules), so a modified copy of the app cannot get around them.
//
//   anyone with the link   reads the map, lab items, reorder list and change feed
//   signed-in member       changes lab data; adds, uses and edits their own private items
//   admin                  also manages the members list and loads the starter layout
import type { Op } from './ops'
import type { Actor } from './types'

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
