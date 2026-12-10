import { useQuery } from '@tanstack/react-query'
import { listMembers, type Member } from './api'
import { MANAGE_COPY as M } from './manageCopy'
import { memberName } from './MemberBits'

/** CLUB-103 5-3 and CLUB-108: active regular members (not officers, not the leaver) who can take over. */
export function useOfficerCandidates(
  clubId: string,
  leaverMembershipId: string,
  enabled: boolean,
) {
  const officers = useQuery({
    queryKey: ['club-member', clubId, leaverMembershipId, 'officer-candidates'],
    // Every page: a candidate (the default one too) must not fall off the first 100.
    queryFn: async ({ signal }) => {
      const filter = { status: ['ACTIVE'], memberType: 'REGULAR' }
      const first = await listMembers(clubId, filter, 0, signal, 100)
      const rest = await Promise.all(
        Array.from({ length: Math.max(first.totalPages - 1, 0) }, (_, i) =>
          listMembers(clubId, filter, i + 1, signal, 100),
        ),
      )
      return [first, ...rest].flatMap((p) => p.items)
    },
    enabled,
    gcTime: 0,
  })
  const candidates = (officers.data ?? []).filter(
    (c) => c.role !== 'CLUB_ADMIN' && c.id !== leaverMembershipId,
  )
  return { officers, candidates }
}

export function OfficerSelect({
  candidates,
  value,
  onChange,
}: {
  candidates: Member[]
  value: string | undefined
  onChange: (membershipId: string) => void
}) {
  if (candidates.length <= 1) return null
  return (
    <select
      aria-label={M.changeOfficerSuccessor}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {candidates.map((c) => (
        <option key={c.id} value={c.id}>
          {memberName(c)}
        </option>
      ))}
    </select>
  )
}
