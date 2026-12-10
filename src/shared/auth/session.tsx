import { useQuery } from '@tanstack/react-query'
import { createContext, use, useEffect, type ReactNode } from 'react'
import {
  getMe,
  getMemberships,
  type Me,
  type Membership,
} from '../../features/auth/api'
import { setSignedIn } from '../api/client'
import { isApiError } from '../api/errors'

export type Session = {
  /** `error`: /me or the memberships failed for a reason other than authentication. */
  status: 'loading' | 'anonymous' | 'authenticated' | 'error'
  me?: Me
  memberships: Membership[]
  pendingCount: number
  invitedCount: number
}

const SessionContext = createContext<Session>({
  status: 'loading',
  memberships: [],
  pendingCount: 0,
  invitedCount: 0,
})

// G-05: graduated members keep read access.
const CLUB_ACCESS_STATUSES = ['ACTIVE', 'ON_LEAVE', 'GRADUATED']
// ON_LEAVE has the same rights as ACTIVE; graduating removes the admin role.
const CLUB_ADMIN_STATUSES = ['ACTIVE', 'ON_LEAVE']

const NO_MEMBERSHIPS = { memberships: [], pendingCount: 0, invitedCount: 0 }

export const isClubMember = (s: Session, clubId: string) =>
  s.memberships.some(
    (m) => m.clubId === clubId && CLUB_ACCESS_STATUSES.includes(m.status),
  )

export const isClubAdmin = (s: Session, clubId: string) =>
  s.memberships.some(
    (m) =>
      m.clubId === clubId &&
      m.role === 'CLUB_ADMIN' &&
      CLUB_ADMIN_STATUSES.includes(m.status),
  )

// G-08: an INACTIVE club hides all write buttons except for Super Admin.
export const isClubWritable = (s: Session, clubId: string) =>
  Boolean(s.me?.isSuperAdmin) ||
  s.memberships.some((m) => m.clubId === clubId && m.club.status === 'ACTIVE')

export function SessionProvider({ children }: { children: ReactNode }) {
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
    staleTime: 60_000,
  })
  // Only a 401 ends the session: a failed refetch keeps the data it already has.
  const unauthenticated =
    isApiError(meQuery.error) && meQuery.error.status === 401
  const signedIn = meQuery.data !== undefined && !unauthenticated
  const membershipsQuery = useQuery({
    queryKey: ['me', 'memberships'],
    queryFn: getMemberships,
    enabled: signedIn,
  })

  useEffect(() => setSignedIn(signedIn), [signedIn])

  const session: Session = !signedIn
    ? unauthenticated
      ? { status: 'anonymous', ...NO_MEMBERSHIPS }
      : {
          status: meQuery.isError ? 'error' : 'loading',
          ...NO_MEMBERSHIPS,
        }
    : membershipsQuery.data
      ? {
          status: 'authenticated',
          me: meQuery.data,
          memberships: membershipsQuery.data.items,
          pendingCount: membershipsQuery.data.pendingCount,
          invitedCount: membershipsQuery.data.invitedCount,
        }
      : {
          status: membershipsQuery.isError ? 'error' : 'loading',
          me: meQuery.data,
          ...NO_MEMBERSHIPS,
        }

  return <SessionContext value={session}>{children}</SessionContext>
}

export const useSession = () => use(SessionContext)
