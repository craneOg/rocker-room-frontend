import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { saveLastClubId } from '../../shared/lib/lastClub'
import { putLastViewed } from './api'

/**
 * HOME-002: switch to a club. Records it server-side (API-140) and in localStorage, then opens
 * its home. A failed record must not block the switch: it only affects the "last viewed" order.
 */
export function useSwitchClub() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  return async (membershipId: string, clubId: string) => {
    saveLastClubId(clubId)
    await putLastViewed(membershipId).catch(() => undefined)
    // The list is ordered by last viewed, so read it again.
    void queryClient.invalidateQueries({ queryKey: ['me', 'memberships'] })
    navigate(`/clubs/${clubId}`)
  }
}
