import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { API_PATHS } from '../shared/api/assumptions'
import {
  callsTo,
  findScreen,
  json,
  renderApp,
  setupDom,
  stubApi,
} from '../test/harness'

setupDom()

const me = {
  id: '1',
  name: '송예림',
  handle: 'yerim',
  profileImageUrl: null,
  onboardingRequired: false,
  isSuperAdmin: false,
}
const membership = (
  id: string,
  name: string,
  role = 'MEMBER',
  clubStatus = 'ACTIVE',
) => ({
  id: `m${id}`,
  clubId: id,
  club: {
    id,
    name,
    clubType: 'BAND',
    status: clubStatus,
    profileImageUrl: null,
    themeColor: null,
  },
  role,
  status: 'ACTIVE',
  invitationExpiresAt: null,
  requestedAt: null,
})

function open(items: ReturnType<typeof membership>[], path: string) {
  const fetchMock = stubApi({
    [`GET ${API_PATHS.me}`]: () => json(me),
    [`GET ${API_PATHS.memberships}`]: () =>
      json({ items, pendingCount: 2, invitedCount: 3 }),
    'PUT /api/v1/me/memberships/m2/last-viewed': () =>
      json({ membershipId: 'm2', lastViewedAt: '2026-11-02T10:00:00+09:00' }),
  })
  return { fetchMock, router: renderApp(path) }
}

describe('COM-001 / HOME-002 club switcher', () => {
  it('shows the inactive banner once, only for an INACTIVE club', async () => {
    open([membership('1', '한빛 밴드', 'MEMBER', 'INACTIVE')], '/me')
    await findScreen('MY-001')
    const banner = await screen.findAllByText(
      '이 동아리는 비활성 상태입니다. 열람만 가능합니다.',
    )
    expect(banner.length).toBe(1)
  })

  it('shows the 임원 badge on the trigger and the pending line in the sheet', async () => {
    open([membership('1', '한빛 밴드', 'CLUB_ADMIN')], '/clubs/1/performances')
    const trigger = (
      await screen.findAllByRole('button', { name: /한빛 밴드/ })
    )[0] as HTMLElement
    expect(within(trigger).getByText('임원')).toBeTruthy()
    expect(within(trigger).getByText('밴드')).toBeTruthy()
    fireEvent.click(trigger)
    expect(
      await screen.findByText('가입 승인 대기 2 · 받은 초대 3'),
    ).toBeTruthy()
  })

  it('calls API-140 and opens the chosen club home', async () => {
    const { fetchMock, router } = open(
      [membership('1', '한빛 밴드'), membership('2', '서울 인디')],
      '/clubs/1/performances',
    )
    const trigger = (
      await screen.findAllByRole('button', { name: /한빛 밴드/ })
    )[0] as HTMLElement
    fireEvent.click(trigger)
    fireEvent.click(await screen.findByRole('button', { name: /서울 인디/ }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/clubs/2'))
    const [call] = callsTo(fetchMock, '/api/v1/me/memberships/m2/last-viewed')
    expect(call?.[1]?.method).toBe('PUT')
    expect(call?.[1]?.body).toBe('{}')
    expect(localStorage.getItem('lastClubId')).toBe('2')
    // the "recently viewed" order comes from the server, so the list is read again
    await waitFor(() =>
      expect(callsTo(fetchMock, API_PATHS.memberships).length).toBeGreaterThan(
        1,
      ),
    )
  })
})
