import { describe, expect, it } from 'vitest'
import { canAdminWrite, canMemberWrite, isOpen } from './writeGuard'

describe('writeGuard (COM-001, G-08, G-10)', () => {
  it('isOpen rejects CLOSED or past deadlines', () => {
    expect(isOpen('OPEN', null)).toBe(true)
    expect(isOpen('OPEN', '2099-01-01T00:00:00Z')).toBe(true)
    expect(isOpen('CLOSED', null)).toBe(false)
    expect(isOpen('OPEN', '2020-01-01T00:00:00Z')).toBe(false)
  })

  it('canMemberWrite returns false when club is INACTIVE, performance is FINISHED, or deadline passed', () => {
    expect(canMemberWrite(false, 'ACTIVE', 'candidate', 'OPEN', null)).toBe(
      false,
    )
    expect(canMemberWrite(true, 'FINISHED', 'candidate', 'OPEN', null)).toBe(
      false,
    )
    expect(
      canMemberWrite(true, 'ACTIVE', 'team', 'OPEN', '2020-01-01T00:00:00Z'),
    ).toBe(false)
    expect(canMemberWrite(true, 'LOCKED', 'availability', 'OPEN', null)).toBe(
      true,
    )
    expect(canMemberWrite(true, 'LOCKED', 'vote', 'OPEN', null)).toBe(false)
  })

  it('canAdminWrite returns false when club is INACTIVE or performance is FINISHED/CANCELED', () => {
    expect(canAdminWrite(false, 'ACTIVE', 'songAndTeam')).toBe(false)
    expect(canAdminWrite(true, 'FINISHED', 'schedule')).toBe(false)
    expect(canAdminWrite(true, 'CANCELED', 'info')).toBe(false)
    expect(canAdminWrite(true, 'LOCKED', 'policy')).toBe(false)
    expect(canAdminWrite(true, 'LOCKED', 'schedule')).toBe(true)
  })
})
