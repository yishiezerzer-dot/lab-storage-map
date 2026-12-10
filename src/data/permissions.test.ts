import { describe, expect, it } from 'vitest'
import { standInBackend } from './backend'
import { memberChangeProblem, opProblem, type Member } from './permissions'
import { starterSnapshot } from './starter'
import { emptySnapshot } from './types'

const NOW = '2026-12-10T09:00:00.000Z'
const member = (email: string, role: Member['role'] = 'member'): Member => ({ email, name: email.split('@')[0], role, addedBy: 't', addedAt: NOW })
const session = (email: string) => ({ uid: 'standin:' + email, name: email.split('@')[0], email, photoURL: '' })

describe('who may change what', () => {
  it('members change lab data; only admins load the starter layout', () => {
    const use = { type: 'use', id: 'ex-1', amount: 1 } as const
    expect(opProblem(null, use)).toMatch(/members list/)
    expect(opProblem('member', use)).toBeNull()
    expect(opProblem('member', { type: 'loadStarter', data: starterSnapshot() })).toMatch(/admin/)
    expect(opProblem('admin', { type: 'loadStarter', data: starterSnapshot() })).toBeNull()
  })

  it('the lab always keeps at least one admin', () => {
    const list = [member('a@lab.test', 'admin'), member('b@lab.test')]
    expect(memberChangeProblem(list, { type: 'remove', email: 'a@lab.test' })).toMatch(/at least one admin/)
    expect(memberChangeProblem(list, { type: 'set', member: member('a@lab.test', 'member') })).toMatch(/at least one admin/)
    expect(memberChangeProblem(list, { type: 'remove', email: 'b@lab.test' })).toBeNull()
    const twoAdmins = [...list, member('c@lab.test', 'admin')]
    expect(memberChangeProblem(twoAdmins, { type: 'remove', email: 'a@lab.test' })).toBeNull()
  })

  it('needs a real email address', () => {
    expect(memberChangeProblem([], { type: 'set', member: member('not-an-email') })).toMatch(/email/)
  })
})

describe('the stand-in follows the same rules as Firebase', () => {
  async function lab() {
    const b = standInBackend(null, 0)
    await b.signIn({ name: 'Admin', email: 'Admin@Lab.test' })
    return b
  }

  it('the first person to sign in becomes admin (stand-in only), with the email in lower case', async () => {
    const b = await lab()
    const roles: (string | null)[] = []
    b.watchRole('admin@lab.test', (r) => roles.push(r), () => {})
    await new Promise((r) => setTimeout(r, 5))
    expect(roles).toEqual(['admin'])
  })

  it('refuses changes from someone who is not on the members list', async () => {
    const b = await lab()
    await b.commit({ type: 'loadStarter', data: starterSnapshot() }, session('admin@lab.test'), emptySnapshot())
    await expect(b.commit({ type: 'use', id: 'ex-1', amount: 1 }, session('stranger@lab.test'), starterSnapshot())).rejects.toMatchObject({
      code: 'not_allowed',
    })
  })

  it('only admins manage members, and a member added by an admin can then make changes', async () => {
    const b = await lab()
    await b.commit({ type: 'loadStarter', data: starterSnapshot() }, session('admin@lab.test'), emptySnapshot())
    await b.saveMember(member('ari@lab.test'), session('admin@lab.test'))
    await expect(b.saveMember(member('eve@lab.test'), session('ari@lab.test'))).rejects.toMatchObject({ code: 'not_allowed' })
    await expect(b.removeMember('admin@lab.test', session('ari@lab.test'))).rejects.toMatchObject({ code: 'not_allowed' })
    const after = await b.commit({ type: 'use', id: 'ex-1', amount: 1 }, session('ari@lab.test'), starterSnapshot())
    expect(after.items.find((i) => i.id === 'ex-1')!.quantity).toBe(1)
  })

  it('a removed member can no longer make changes', async () => {
    const b = await lab()
    await b.commit({ type: 'loadStarter', data: starterSnapshot() }, session('admin@lab.test'), emptySnapshot())
    await b.saveMember(member('ari@lab.test'), session('admin@lab.test'))
    await b.removeMember('ari@lab.test', session('admin@lab.test'))
    await expect(b.commit({ type: 'use', id: 'ex-1', amount: 1 }, session('ari@lab.test'), starterSnapshot())).rejects.toMatchObject({
      code: 'not_allowed',
    })
  })

  it('the members list is hidden from non-admins', async () => {
    const b = await lab()
    await b.signOut()
    const seen = await new Promise<string>((resolve) => b.watchMembers(() => resolve('list'), () => resolve('refused')))
    expect(seen).toBe('refused')
  })
})
