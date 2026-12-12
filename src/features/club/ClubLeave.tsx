import { Button, Typography } from '@montage-ui/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import type { Membership, MembershipList } from '../auth/api'
import { isClubMember, useSession } from '../../shared/auth/session'
import { COPY } from '../../shared/ui/copy'
import { feedback } from '../../shared/ui/feedbackBus'
import { ListSkeleton } from '../../shared/ui/StateViews'
import {
  defaultLeaderPick,
  getLeavePreview,
  hasLeaderPicker,
  leaveClub,
  type LeavePreview,
} from './settingsApi'
import { SETTINGS_COPY as T } from './settingsCopy'
import { memberName } from './MemberBits'
import { OfficerSelect, useOfficerCandidates } from './OfficerSuccessor'
import { LoadError } from './SettingsViews'

const MEMBERSHIPS_KEY = ['me', 'memberships']
// What the user decided on: if any of it differs at the last moment, they must confirm again.
const signature = (p: LeavePreview) =>
  JSON.stringify([p.succession, p.performanceImpacts, p.teamLeaderCandidates])

/** CLUB-108: leave the current club after seeing who takes over (self only). */
export function ClubLeave() {
  const { clubId = '' } = useParams()
  const session = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const membership = session.memberships.find(
    (m) => m.clubId === clubId && isClubMember(session, clubId),
  )
  const clubName = membership?.club.name ?? ''
  const key = ['club', clubId, 'leave-preview']
  const fetchPreview = () => getLeavePreview(clubId)
  const preview = useQuery({ queryKey: key, queryFn: fetchPreview })
  // teamId -> chosen successor; a team without a pick uses its default.
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [officerPick, setOfficerPick] = useState<string>()
  const officerDefault =
    preview.data?.succession?.candidateMembershipId ?? undefined
  const { officers, candidates: officerCandidates } = useOfficerCandidates(
    clubId,
    membership?.id ?? '',
    !!preview.data?.succession?.candidateName && !!membership,
  )

  const left = useRef<Membership>(null)
  // Dropping the membership while this screen is still shown would turn it into a 404 view.
  useEffect(
    () => () => {
      const membership = left.current
      if (!membership) return
      queryClient.setQueryData<MembershipList>(
        MEMBERSHIPS_KEY,
        (d) =>
          d && { ...d, items: d.items.filter((m) => m.id !== membership.id) },
      )
      void queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_KEY })
    },
    [queryClient],
  )

  const leave = useMutation({
    mutationFn: (v: { membership: Membership; data: LeavePreview }) =>
      leaveClub(
        clubId,
        v.membership.id,
        v.data.teamLeaderCandidates.flatMap((t) => {
          // DRAFT is deleted and SUBMITTED hands over by itself: no successor is sent.
          if (!hasLeaderPicker(t)) return []
          const membershipId = picks[t.teamId] ?? defaultLeaderPick(t)
          return membershipId ? [{ teamId: t.teamId, membershipId }] : []
        }),
        // Sent only when changed: otherwise the server's own pick stands.
        officerPick && officerPick !== officerDefault ? officerPick : undefined,
      ),
    onSuccess: (_, { membership }) => {
      const next = session.memberships.find(
        (m) => m.clubId !== clubId && isClubMember(session, m.clubId),
      )
      // Dropped from the cache only once this screen is gone (see the effect below).
      left.current = membership
      void navigate(next ? `/clubs/${next.clubId}` : '/start', {
        replace: true,
      })
      feedback.toast(T.left)
    },
    // The successors may be stale (RULE_VIOLATION): show the server's current picture.
    onError: () => void queryClient.invalidateQueries({ queryKey: key }),
  })

  const confirmLeave = async (shown: LeavePreview) => {
    if (!membership) return
    const choice = await feedback.dialog({
      title: T.leaveConfirmTitle(clubName),
      cancelLabel: T.cancel,
      confirmLabel: T.leaveConfirm,
      danger: true,
    })
    if (choice !== 'confirm') return
    // COM-004 R-3: look again right before acting.
    let fresh: LeavePreview
    try {
      fresh = await queryClient.fetchQuery({
        queryKey: key,
        queryFn: fetchPreview,
        staleTime: 0,
      })
    } catch {
      return // the global handler has told the user
    }
    if (signature(fresh) !== signature(shown)) {
      setPicks({})
      setOfficerPick(undefined)
      await feedback.dialog({
        title: T.leaveChangedTitle,
        description: T.leaveChangedDescription,
        confirmLabel: COPY.confirm,
      })
      return
    }
    leave.mutate({ membership, data: fresh })
  }

  if (preview.isError)
    return <LoadError onRetry={() => void preview.refetch()} />
  const data = preview.data
  if (!data)
    return (
      <div className="start" data-screen-id="CLUB-108">
        <ListSkeleton rows={3} />
      </div>
    )

  const successor = data.succession
  const pickedOfficer = officerCandidates.find(
    (c) => c.id === (officerPick ?? officerDefault),
  )
  const leaderTeams = data.teamLeaderCandidates
  return (
    <div className="start" data-screen-id="CLUB-108">
      <Typography variant="title2" weight="bold" as="h1">
        {T.leaveTitle}
      </Typography>
      <Typography variant="body2">{T.leaveNotice(clubName)}</Typography>

      {data.performanceImpacts.length > 0 ? (
        <section className="start-section">
          <Typography variant="body2" weight="bold">
            {T.leaveImpacts}
          </Typography>
          <ul className="restore-notes-list">
            {data.performanceImpacts.map((p) => (
              <li key={p.performanceId}>
                {p.teamName
                  ? `${p.performanceName} · ${p.teamName}`
                  : p.performanceName}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {successor ? (
        <section className="start-section">
          <Typography variant="body2" weight="bold">
            {T.leaveSuccession}
          </Typography>
          {successor.candidateName ? (
            <>
              <Typography variant="body1">
                {pickedOfficer
                  ? memberName(pickedOfficer)
                  : successor.candidateName}
              </Typography>
              {officers.isError ? (
                <Button
                  variant="outlined"
                  size="small"
                  onClick={() => void officers.refetch()}
                >
                  {COPY.retry}
                </Button>
              ) : null}
              <OfficerSelect
                candidates={officerCandidates}
                value={officerPick ?? officerDefault}
                onChange={setOfficerPick}
              />
            </>
          ) : (
            <Typography
              variant="body2"
              color="semantic.foreground.negative.primary"
            >
              {T.leaveNoSuccessor}
            </Typography>
          )}
        </section>
      ) : null}

      {leaderTeams.map((t) => {
        const team = `${t.performanceName} ${t.teamName}`
        if (t.teamStatus === 'DRAFT')
          return (
            <section key={t.teamId} className="start-section">
              <Typography variant="body2">
                {T.leaderTeamDeleted(team)}
              </Typography>
            </section>
          )
        if (t.teamStatus === 'SUBMITTED') {
          const auto = t.candidates.find(
            (c) => c.membershipId === t.defaultMembershipId,
          )
          return (
            <section key={t.teamId} className="start-section">
              <Typography variant="body2">
                {auto
                  ? T.leaderAutoSuccessor(team, auto.displayName)
                  : T.leaderAutoNone(team)}
              </Typography>
            </section>
          )
        }
        return (
          <section key={t.teamId} className="start-section">
            <label htmlFor={`leader-${t.teamId}`}>
              <Typography variant="body2" weight="bold">
                {T.leaderSuccessor(team)}
              </Typography>
            </label>
            <select
              id={`leader-${t.teamId}`}
              className="leave-select"
              disabled={t.candidates.length === 0}
              value={picks[t.teamId] ?? defaultLeaderPick(t) ?? ''}
              onChange={(e) =>
                setPicks((p) => ({ ...p, [t.teamId]: e.target.value }))
              }
            >
              {t.candidates.length === 0 ? (
                <option value="">{T.noLeader}</option>
              ) : (
                t.candidates.map((c) => (
                  <option key={c.membershipId} value={c.membershipId}>
                    {c.displayName}
                  </option>
                ))
              )}
            </select>
          </section>
        )
      })}

      <Button
        color="negative"
        size="large"
        disabled={!membership}
        loading={leave.isPending}
        onClick={() => void confirmLeave(data)}
      >
        {T.leave}
      </Button>
    </div>
  )
}
