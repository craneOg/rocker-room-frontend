import {
  ContentBadge,
  Modal,
  ModalContainer,
  ModalContent,
  ModalHeading,
  ModalTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Typography,
} from '@montage-ui/core'
import { IconCheck, IconChevronDown } from '@montage-ui/icon'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import type { Membership } from '../features/auth/api'
import { useSwitchClub } from '../features/auth/useSwitchClub'
import { CLUB_TYPE_LABEL } from '../features/club/copy'
import { useSession } from '../shared/auth/session'
import { readLastClubId } from '../shared/lib/lastClub'
import { Badge } from '../shared/ui/Badge'
import type { BadgeValue } from '../shared/ui/badges'

// HOME-002 / COM-001 copy. assumed: the sheet title (the spec's page title), the 비활성 badge text.
const T = {
  title: '동아리 전환',
  inactive: '비활성',
  pending: (n: number) => `가입 승인 대기 ${n}`,
  invited: (n: number) => `받은 초대 ${n}`,
  add: '+ 동아리 만들기·가입하기',
} as const

const ACCESS = ['ACTIVE', 'ON_LEAVE', 'GRADUATED']

/** The club the shell shows: the one in the URL, else the last opened, else the first (server order). */
export function useCurrentMembership(): Membership | undefined {
  const { clubId } = useParams()
  const { memberships } = useSession()
  const usable = memberships.filter((m) => ACCESS.includes(m.status))
  const wanted = clubId ?? readLastClubId()
  return usable.find((m) => m.clubId === wanted) ?? usable[0]
}

function ClubBadges({ m }: { m: Membership }) {
  return (
    <>
      <ContentBadge size="small" color="neutral" variant="outlined">
        {CLUB_TYPE_LABEL[m.club.clubType] ?? m.club.clubType}
      </ContentBadge>
      {m.role === 'CLUB_ADMIN' ? (
        <Badge kind="membership" value="CLUB_ADMIN" />
      ) : null}
    </>
  )
}

function SwitchList({
  current,
  onDone,
}: {
  current: Membership
  onDone: () => void
}) {
  const { memberships, pendingCount, invitedCount } = useSession()
  const navigate = useNavigate()
  const switchClub = useSwitchClub()
  const clubs = memberships.filter((m) => ACCESS.includes(m.status))
  const go = (to: string) => {
    onDone()
    navigate(to)
  }
  return (
    <div className="club-switch">
      {clubs.map((m) => (
        <button
          key={m.id}
          type="button"
          className="club-switch-row"
          aria-current={m.id === current.id}
          onClick={() => {
            onDone()
            void switchClub(m.id, m.clubId)
          }}
        >
          {m.club.profileImageUrl ? (
            <img
              className="club-switch-photo"
              src={m.club.profileImageUrl}
              alt=""
              style={{ borderColor: m.club.themeColor ?? undefined }}
            />
          ) : (
            <span
              className="club-switch-photo"
              aria-hidden
              style={{ borderColor: m.club.themeColor ?? undefined }}
            >
              {m.club.name.charAt(0)}
            </span>
          )}
          <Typography variant="body1" weight="bold">
            {m.club.name}
          </Typography>
          <ClubBadges m={m} />
          {m.status === 'ON_LEAVE' || m.status === 'GRADUATED' ? (
            <Badge
              kind="membership"
              value={m.status as BadgeValue<'membership'>}
            />
          ) : null}
          {m.club.status === 'INACTIVE' ? (
            <ContentBadge size="small" color="neutral" variant="outlined">
              {T.inactive}
            </ContentBadge>
          ) : null}
          {m.id === current.id ? <IconCheck aria-hidden /> : null}
        </button>
      ))}
      {pendingCount + invitedCount > 0 ? (
        <button
          type="button"
          className="club-switch-row"
          onClick={() => go('/start')}
        >
          <Typography variant="body2">
            {`${T.pending(pendingCount)} · ${T.invited(invitedCount)}`}
          </Typography>
        </button>
      ) : null}
      <button
        type="button"
        className="club-switch-row"
        onClick={() => go('/start')}
      >
        <Typography variant="body2" weight="bold">
          {T.add}
        </Typography>
      </button>
    </div>
  )
}

/**
 * COM-001 1: the current club (name, ▼, type and 임원 badges). Opens HOME-002: a bottom sheet
 * on the phone top bar, a dropdown in the web sidebar.
 */
export function ClubSwitcher({ variant }: { variant: 'sheet' | 'dropdown' }) {
  const current = useCurrentMembership()
  const [open, setOpen] = useState(false)
  if (!current) return null
  const trigger = (
    <button type="button" className="club-switch-trigger">
      <Typography variant="body1" weight="bold">
        {current.club.name}
      </Typography>
      <IconChevronDown aria-hidden />
      <ClubBadges m={current} />
    </button>
  )
  const list = <SwitchList current={current} onDone={() => setOpen(false)} />
  return variant === 'sheet' ? (
    <Modal open={open} onOpenChange={setOpen}>
      <ModalTrigger>{trigger}</ModalTrigger>
      <ModalContainer variant="bottom">
        <ModalContent>
          <ModalHeading>{T.title}</ModalHeading>
          {list}
        </ModalContent>
      </ModalContainer>
    </Modal>
  ) : (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger>{trigger}</PopoverTrigger>
      <PopoverContent>{list}</PopoverContent>
    </Popover>
  )
}
