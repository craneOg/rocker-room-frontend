/**
 * COM-001 common write-button visibility rules (G-08, G-10, Rules 2.1).
 */
export type MemberWriteFeature =
  'application' | 'team' | 'candidate' | 'playability' | 'vote' | 'availability'

export type AdminWriteKind = 'songAndTeam' | 'schedule' | 'info' | 'policy'

/** A feature is usable while OPEN and before its deadline (G-10). */
export const isOpen = (state: string, deadline: string | null) =>
  state === 'OPEN' && (deadline === null || Date.parse(deadline) > Date.now())

export function canMemberWrite(
  clubWritable: boolean,
  perfStatus: string | undefined,
  feature: MemberWriteFeature,
  state: string,
  deadline: string | null,
): boolean {
  if (!clubWritable || !perfStatus) return false
  if (!isOpen(state, deadline)) return false
  if (feature === 'availability')
    return perfStatus === 'ACTIVE' || perfStatus === 'LOCKED'
  return perfStatus === 'ACTIVE'
}

export function canAdminWrite(
  clubWritable: boolean,
  perfStatus: string | undefined,
  kind: AdminWriteKind,
): boolean {
  if (!clubWritable || !perfStatus) return false
  if (perfStatus === 'FINISHED' || perfStatus === 'CANCELED') return false
  if (kind === 'policy')
    return perfStatus === 'DRAFT' || perfStatus === 'ACTIVE'
  return (
    perfStatus === 'DRAFT' || perfStatus === 'ACTIVE' || perfStatus === 'LOCKED'
  )
}
