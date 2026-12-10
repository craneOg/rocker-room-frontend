import { useNavigate } from 'react-router'
import { saveLastClubId } from '../../shared/lib/lastClub'
import { putLastViewed } from './api'

/**
 * HOME-002: switch to a club. Records it server-side (API-140) and in localStorage, then opens
 * its home. A failed record must not block the switch: it only affects the "last viewed" order.
 */
export function useSwitchClub() {
  const navigate = useNavigate()
  return async (membershipId: string, clubId: string) => {
    saveLastClubId(clubId)
    await putLastViewed(membershipId).catch(() => undefined)
    navigate(`/clubs/${clubId}`)
  }
}
