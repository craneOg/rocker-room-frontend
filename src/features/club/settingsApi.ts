import { api } from '../../shared/api/client'
import { isApiError } from '../../shared/api/errors'
import type { TeamStatus } from '../team/teamApi'

// CLUB-106 / 107 / 108 (Notion API spec; confirmed unless noted). IDs are strings.
const club = (clubId: string) => `/api/v1/clubs/${clubId}`

/** API-015 / API-016: only the field CLUB-106 reads and writes is typed. */
export type ClubSettings = { id: string; isSearchable: boolean }

export const getClubSettings = (clubId: string) =>
  api.get<ClubSettings>(club(clubId))
export const setSearchable = (clubId: string, isSearchable: boolean) =>
  api.patch<ClubSettings>(club(clubId), { isSearchable })

/** API-017 / 018 / 019. `joinCode` is null while the code is switched off. */
export type JoinCodeInfo = { joinCode: string | null }

export const getJoinCode = (clubId: string) =>
  api.get<JoinCodeInfo>(`${club(clubId)}/join-code`)
/** Issues a new code; from the "off" state it switches the code on again (CLUB-106 2). */
export const regenerateJoinCode = (clubId: string) =>
  api.post<{ joinCode: string }>(`${club(clubId)}/join-code/regenerate`, {})
export const disableJoinCode = (clubId: string) =>
  api.delete<void>(`${club(clubId)}/join-code`)

/** API-033..035. `memberCount` comes with the list only. */
export type Part = {
  id: string
  name: string
  displayOrder: number
  isActive: boolean
  /** Optimistic-lock version (API-033..035, 164), a string; sent back as `expectedRevision`. */
  revision: string
  memberCount?: number
}

export const PART_NAME_MAX = 50

/**
 * 409 DUPLICATE (PART_NAME_TAKEN). The screen shows it as helper text, so it is no ApiError and
 * stays out of the global handler (which would toast the server message).
 */
export class PartNameTakenError extends Error {
  constructor() {
    super('part name taken')
    this.name = 'PartNameTakenError'
  }
}

const nameTaken = async <T>(call: Promise<T>) => {
  try {
    return await call
  } catch (e) {
    if (isApiError(e, 'DUPLICATE')) throw new PartNameTakenError()
    throw e
  }
}

export const getParts = async (clubId: string) =>
  (await api.get<{ items: Part[] }>(`${club(clubId)}/parts`)).items
export const addPart = (clubId: string, name: string, displayOrder: number) =>
  nameTaken(api.post<Part>(`${club(clubId)}/parts`, { name, displayOrder }))
/** API-035. A stale `expectedRevision` answers 409 VERSION_CONFLICT (the global handler reloads). */
export const updatePart = (
  clubId: string,
  partId: string,
  patch: { expectedRevision: string; name?: string; displayOrder?: number },
) => nameTaken(api.patch<Part>(`${club(clubId)}/parts/${partId}`, patch))
/** API-164: deactivate / reactivate. The response is the full Part (spec). */
export const setPartActive = (
  clubId: string,
  partId: string,
  expectedRevision: string,
  isActive: boolean,
) =>
  api.put<Part>(`${club(clubId)}/parts/${partId}/status`, {
    expectedRevision,
    isActive,
  })

/** API-145. Confirmed by the backend: `succession` is an object only when the caller is the sole active officer, else null; the key is always present. */
export type TeamLeaderCandidates = {
  performanceId: string
  performanceName: string
  teamId: string
  teamName: string
  /** DRAFT: the team is deleted; SUBMITTED: leadership passes to `defaultMembershipId` automatically. */
  teamStatus: TeamStatus
  defaultMembershipId: string | null
  candidates: { membershipId: string; displayName: string }[]
}
/** DRAFT is deleted and SUBMITTED hands over by itself: only the other teams let the user pick. */
export const hasLeaderPicker = (t: TeamLeaderCandidates) =>
  t.teamStatus !== 'DRAFT' && t.teamStatus !== 'SUBMITTED'
/** The server's default successor; the first candidate only when it names none. */
export const defaultLeaderPick = (t: TeamLeaderCandidates) =>
  t.defaultMembershipId ?? t.candidates[0]?.membershipId
export type LeavePreview = {
  role: string
  succession?: {
    type: string
    candidateMembershipId: string | null
    candidateName: string | null
  } | null
  performanceImpacts: {
    performanceId: string
    performanceName: string
    participationStatus: string
    isTeamLeader: boolean
    teamName: string | null
  }[]
  teamLeaderCandidates: TeamLeaderCandidates[]
  warnings: string[]
}

export const getLeavePreview = (clubId: string) =>
  api.get<LeavePreview>(`${club(clubId)}/memberships/me/leave-preview`)

/** API-030 (self leave). `successorMembershipId` only when changed: otherwise the server's own pick stands. */
export const leaveClub = (
  clubId: string,
  membershipId: string,
  teamLeaderSuccessors: { teamId: string; membershipId: string }[],
  successorMembershipId?: string,
) =>
  api.post<unknown>(`${club(clubId)}/memberships/${membershipId}/withdraw`, {
    teamLeaderSuccessors,
    successorMembershipId,
  })
