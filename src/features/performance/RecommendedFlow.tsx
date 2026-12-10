import { Button, Typography } from '@montage-ui/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { getSetlist, setlistKey } from '../setlist/setlistApi'
import type { PerformanceDetail } from './types'
import { VIEW_COPY as T } from './viewCopy'
import './policy.css'

type Kind =
  | 'recruit'
  | 'register'
  | 'team'
  | 'candidate'
  | 'vote'
  | 'select'
  | 'assign'
  | 'setlist'
  | 'rehearsal'

// PERF-002 flow column per preset: [kind, label]. CUSTOM has no fixed flow.
const FLOW: Record<string, [Kind, string][]> = {
  TEAM_FIRST: [
    ['recruit', '참여자 모집'],
    ['team', '팀 편성'],
    ['candidate', '팀별 후보곡'],
    ['vote', '가불·투표'],
    ['select', '곡 선정'],
    ['setlist', '세트리스트'],
    ['rehearsal', '합주'],
  ],
  SONG_FIRST: [
    ['recruit', '참여자 모집'],
    ['candidate', '후보곡'],
    ['vote', '가불·투표'],
    ['select', '곡 선정'],
    ['assign', '연주자 배정·팀 구성'],
    ['setlist', '세트리스트'],
    ['rehearsal', '합주'],
  ],
  SONG_FIXED: [
    ['register', '곡 직접 등록'],
    ['recruit', '참여자 모집'],
    ['vote', '가불로 세션 지원'],
    ['assign', '연주자 배정'],
    ['setlist', '세트리스트'],
    ['rehearsal', '합주'],
  ],
  SELF_TEAM: [
    ['team', '참여 신청·팀 신청(팀원·곡)'],
    ['vote', '가불·심사·오디션'],
    ['select', '곡 선정'],
    ['setlist', '세트리스트'],
    ['rehearsal', '합주'],
  ],
  BAND: [
    ['team', '기본 팀 자동 생성'],
    ['candidate', '후보곡'],
    ['vote', '가불·투표'],
    ['select', '곡 선정'],
    ['setlist', '세트리스트'],
    ['rehearsal', '합주'],
  ],
}

/** Shortcut and auto-completion of a step: `recruit` is from the spec, the rest confirmed 2026-12-10. `setlist` comes from API-087 (see RecommendedFlow). */
function stepInfo(
  kind: Kind,
  d: PerformanceDetail,
  setlistDone: boolean,
): { to: string; done: boolean } {
  const { policy: p, counts, nextSchedule } = d
  const c = counts ?? {
    participants: 0,
    teams: 0,
    candidateSongs: 0,
    confirmedSongs: 0,
  }
  switch (kind) {
    case 'recruit':
      return {
        to: 'members',
        done: p.applicationState === 'CLOSED' && c.participants >= 1,
      }
    case 'register':
      return { to: 'songs/new', done: c.candidateSongs >= 1 }
    case 'team':
      return { to: 'teams', done: c.teams >= 1 }
    case 'candidate':
      return { to: 'songs', done: c.candidateSongs >= 1 }
    case 'vote':
      return {
        to: 'songs/status',
        done:
          c.candidateSongs >= 1 &&
          p.playabilityState !== 'OPEN' &&
          p.voteState !== 'OPEN',
      }
    case 'select':
      return { to: 'songs', done: c.confirmedSongs >= 1 }
    case 'assign':
      return { to: 'songs', done: c.teams >= 1 }
    case 'setlist':
      return { to: 'setlist', done: setlistDone }
    case 'rehearsal':
      return { to: 'schedules', done: nextSchedule != null }
  }
}

const COLLAPSED_KEY = 'perfFlowCollapsed'
const readCollapsed = () => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

/** PERF-003 7: the preset's recommended flow as a vertical checklist (order is not enforced). */
export function RecommendedFlow({
  detail,
  base,
}: {
  detail: PerformanceDetail
  base: string
}) {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const { clubId, id: performanceId } = detail.performance
  // confirmed 2026-12-10: the setlist step is done when there are confirmed songs and all have an
  // order (API-087 lists the CONFIRMED songs; `setlistOrder` null = no place in the setlist).
  const setlist = useQuery({
    queryKey: setlistKey(clubId, performanceId),
    queryFn: () => getSetlist(clubId, performanceId),
  })
  const setlistDone =
    !!setlist.data &&
    setlist.data.items.length > 0 &&
    setlist.data.items.every((e) => e.song.setlistOrder !== null)
  const steps = FLOW[detail.performance.preset]
  if (!steps) return null
  const toggle = () => {
    setCollapsed(!collapsed)
    try {
      localStorage.setItem(COLLAPSED_KEY, collapsed ? '0' : '1')
    } catch {
      // storage unavailable; the fold state is only a convenience
    }
  }
  return (
    <section className="perf-section" aria-label={T.flowTitle}>
      <div className="perf-card-head">
        <Typography variant="body1" weight="bold" as="h2">
          {T.flowTitle}
        </Typography>
        <Button
          size="small"
          variant="outlined"
          color="assistive"
          aria-expanded={!collapsed}
          onClick={toggle}
        >
          {collapsed ? T.flowExpand : T.flowCollapse}
        </Button>
      </div>
      {collapsed ? null : (
        <ol className="status-checks">
          {steps.map(([kind, label]) => {
            const { to, done } = stepInfo(kind, detail, setlistDone)
            return (
              <li key={`${kind}:${label}`}>
                <span aria-label={done ? T.flowDone : T.flowTodo}>
                  {done ? '✓' : '○'}
                </span>
                <Link to={`${base}/${to}`}>{label}</Link>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
