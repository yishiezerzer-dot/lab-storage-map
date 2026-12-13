import { describe, expect, it } from 'vitest'
import { standInBackend } from '@/data/backend'
import { reportProblem } from '@/data/permissions'
import { starterSnapshot } from '@/data/starter'
import type { Report } from '@/data/types'
import { deviceText, placeText, sortReports, withStatus } from './reports'

const base = (r: Partial<Report> = {}): Report => ({
  id: 'r1', kind: 'equipment', urgency: 'soon', status: 'open', text: 'Balance shows Err 4', roomId: '', unitId: '', sectionId: '', spot: '', itemId: '', photo: '',
  page: '', device: '', reportedBy: 'Dana', reportedByUid: 'u1', reportedAt: '2026-12-01T10:00:00Z', takenBy: '', takenAt: '', fixedBy: '', fixedAt: '', fixNote: '', updatedAt: '2026-12-01T10:00:00Z',
  ...r,
})

describe('problem reports', () => {
  it('urgent open reports come first, fixed ones last', () => {
    const list = [
      base({ id: 'a', urgency: 'later' }),
      base({ id: 'b', status: 'fixed', fixedAt: '2026-12-03' }),
      base({ id: 'c', urgency: 'urgent', reportedAt: '2026-11-01' }),
      base({ id: 'd', urgency: 'later', reportedAt: '2026-12-02' }),
    ]
    expect(sortReports(list).map((r) => r.id)).toEqual(['c', 'd', 'a', 'b'])
  })

  it('names the place: room › cabinet › shelf · where exactly', () => {
    const db = starterSnapshot()
    const section = db.sections[0]
    const unit = db.units.find((u) => u.id === section.unitId)!
    const text = placeText(db, base({ sectionId: section.id, spot: 'back left' }))
    expect(text).toContain(unit.name)
    expect(text).toContain(section.label)
    expect(text.endsWith(' · back left')).toBe(true)
    expect(placeText(db, base({ unitId: unit.id }))).not.toContain(section.label)
  })

  it('records who took it, who fixed it, and clears that on reopening', () => {
    const fixed = withStatus(withStatus(base(), 'working', 'Nir'), 'fixed', 'Nir', ' replaced the fuse ')
    expect(fixed).toMatchObject({ status: 'fixed', takenBy: 'Nir', fixedBy: 'Nir', fixNote: 'replaced the fuse' })
    expect(withStatus(fixed, 'open', 'Dana')).toMatchObject({ status: 'open', takenBy: '', fixedBy: '', fixNote: '' })
  })

  it('describes the device for app problems', () => {
    expect(deviceText('Mozilla/5.0 (Linux; Android 14) AppleWebKit Chrome/131 Mobile Safari/537', 390)).toBe('Chrome on Android · 390px wide')
  })

  it('only members report; only the reporter or an admin deletes; the reporter stays the same', () => {
    expect(reportProblem(null, 'u1', null, base())).toMatch(/members/)
    expect(reportProblem('member', 'u2', null, base())).toMatch(/own name/)
    expect(reportProblem('member', 'u1', null, base({ text: '  ' }))).toMatch(/Write/)
    expect(reportProblem('member', 'u1', null, base())).toBeNull()
    expect(reportProblem('member', 'u2', base(), withStatus(base(), 'working', 'Nir'))).toBeNull()
    expect(reportProblem('member', 'u2', base(), base({ reportedByUid: 'u2' }))).toMatch(/stay/)
    expect(reportProblem('member', 'u2', base(), null)).toMatch(/admin/)
    expect(reportProblem('admin', 'u2', base(), null)).toBeNull()
    expect(reportProblem('member', 'u1', base(), null)).toBeNull()
  })

  it('the stand-in keeps reports for members only', async () => {
    const b = standInBackend(null, 0)
    await b.signIn({ name: 'Dana', email: 'dana@lab.test' })
    const dana = { uid: 'standin:dana@lab.test', name: 'Dana', email: 'dana@lab.test', photoURL: '' }
    await b.saveReport(base({ reportedByUid: dana.uid }), dana, 'admin')
    const seen = await new Promise<Report[]>((resolve) => {
      const stop = b.watchReports((r) => {
        stop()
        resolve(r)
      }, () => {})
    })
    expect(seen.map((r) => r.text)).toEqual(['Balance shows Err 4'])
    await b.signOut()
    const refused = await new Promise<string>((resolve) => {
      const stop = b.watchReports(() => {}, (e) => {
        stop()
        resolve(e.message)
      })
    })
    expect(refused).toMatch(/members/)
  })
})
