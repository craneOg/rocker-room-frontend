import { Typography } from '@montage-ui/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Navigate, useParams } from 'react-router'
import { LoginScreen } from '../auth/LoginScreen'
import { useSession } from '../../shared/auth/session'
import {
  clearPendingInvite,
  savePendingInvite,
} from '../../shared/lib/pendingInvite'
import { PageLoading } from '../../shared/ui/StateViews'
import { previewInvitation, normalizeJoinCode } from './api'
import { CLUB_COPY as T } from './copy'
import { JoinCode } from './JoinCode'

/** AUTH-001 0: who invited, or why the link does not work. Nothing while loading or on other errors. */
function InviteBanner({ code }: { code: string }) {
  const { data } = useQuery({
    queryKey: ['invitation-preview', code],
    queryFn: () => previewInvitation(normalizeJoinCode(code)),
    // The code can be re-issued any time: never show a stale preview.
    gcTime: 0,
  })
  if (!data) return null
  if (data === 'gone' || data === 'limited')
    return (
      <section className="landing-card invite-banner" role="status">
        <Typography variant="body2">
          {data === 'gone' ? T.inviteGone : T.inviteLimited}
        </Typography>
      </section>
    )
  return (
    <section className="landing-card invite-banner" role="status">
      <div className="invite-banner-photo">
        {data.profileImageUrl ? (
          <img src={data.profileImageUrl} alt="" />
        ) : (
          <span>{data.name.charAt(0)}</span>
        )}
      </div>
      <div>
        <Typography variant="body1" weight="bold">
          {T.inviteFrom(data.name)}
        </Typography>
        <Typography
          variant="body2"
          color="semantic.foreground.neutral.secondary"
        >
          {T.inviteHint}
        </Typography>
      </div>
    </section>
  )
}

/**
 * `/join/{code}` (UI-32): logged in -> CLUB-002 with the code filled in; not yet -> keep the
 * code, log in (and onboard), then come back here.
 */
export function JoinLink() {
  const { code = '' } = useParams()
  const { status, me } = useSession()
  const needsLogin = status === 'anonymous' || me?.onboardingRequired === true

  useEffect(() => {
    if (needsLogin) savePendingInvite(code)
    else if (status === 'authenticated') clearPendingInvite()
  }, [needsLogin, status, code])

  if (status === 'loading') return <PageLoading />
  if (status === 'anonymous')
    return <LoginScreen banner={<InviteBanner code={code} />} />
  if (me?.onboardingRequired) return <Navigate to="/onboarding" replace />
  return <JoinCode key={code} initialCode={code} />
}
