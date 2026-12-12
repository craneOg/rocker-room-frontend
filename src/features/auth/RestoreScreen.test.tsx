import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { API_PATHS } from '../../shared/api/assumptions'
import { COPY } from '../../shared/ui/copy'
import {
  apiError,
  callsTo,
  findScreen,
  json,
  renderApp,
  setupDom,
  stubApi,
  type Route,
} from '../../test/harness'
import { AUTH_COPY as T } from './copy'

setupDom()

const defaultInfo = {
  displayName: '송예림',
  profileImageUrl: null,
  withdrawnAt: '2026-09-01T12:00:00+09:00',
  restorableUntil: '2026-11-30T12:00:00+09:00',
}

const user = {
  id: '1',
  name: '송예림',
  handle: null,
  profileImageUrl: null,
  onboardingRequired: true,
  isSuperAdmin: false,
}

function openRestore(extra: Record<string, Route> = {}) {
  const fetchMock = stubApi({
    [`GET ${API_PATHS.me}`]: () => json(user),
    [`GET ${API_PATHS.memberships}`]: () => json({ items: [] }),
    [`GET ${API_PATHS.recoveryInfo}`]: () => json(defaultInfo),
    [`POST ${API_PATHS.restore}`]: () => json({ loginResult: 'EXISTING_USER' }),
    [`POST ${API_PATHS.startNew}`]: () => json({ loginResult: 'NEW_USER' }),
    [`POST ${API_PATHS.logout}`]: () => new Response(null, { status: 204 }),
    ...extra,
  })
  return { fetchMock, router: renderApp('/restore') }
}

describe('AUTH-004 RestoreScreen', () => {
  it('renders recovery info with dates, name, and notes', async () => {
    openRestore()
    await findScreen('AUTH-004')
    await screen.findByText(T.restoreTitle)

    expect(screen.getByText(T.restoreTitle)).toBeTruthy()
    expect(
      screen.getByText(
        '2026.09.01에 탈퇴한 계정이에요. 2026.11.30까지는 이전 프로필로 돌아갈 수 있어요.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('송예림')).toBeTruthy()
    expect(screen.getByText(T.restoreInfoTitle)).toBeTruthy()

    for (const note of T.restoreNotes) {
      expect(screen.getByText(note)).toBeTruthy()
    }

    expect(screen.getByRole('button', { name: T.restoreAction })).toBeTruthy()
    expect(screen.getByRole('button', { name: T.startNewAction })).toBeTruthy()
  })

  it('restores previous profile, sends an empty JSON body and goes to /onboarding (AUTH-002)', async () => {
    const { fetchMock, router } = openRestore()
    await findScreen('AUTH-004')
    await screen.findByText(T.restoreTitle)

    fireEvent.click(screen.getByRole('button', { name: T.restoreAction }))

    await waitFor(() => {
      expect(callsTo(fetchMock, API_PATHS.restore)).toHaveLength(1)
    })
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding')
    })
    expect(screen.getByText(T.restoreWelcome)).toBeTruthy()
    const sent = callsTo(fetchMock, API_PATHS.restore)[0]![1]!
    expect(new Headers(sent.headers).get('Content-Type')).toBe(
      'application/json',
    )
    expect(sent.body).toBe('{}')
  })

  it('starts new account after confirmation, sends an empty JSON body and goes to /onboarding', async () => {
    const { fetchMock, router } = openRestore()
    await findScreen('AUTH-004')
    await screen.findByText(T.restoreTitle)

    fireEvent.click(screen.getByRole('button', { name: T.startNewAction }))

    // Dialog appears
    expect(await screen.findByText(T.startNewConfirmTitle)).toBeTruthy()
    expect(screen.getByText(T.startNewConfirmDescription)).toBeTruthy()

    // Confirm action
    fireEvent.click(screen.getByRole('button', { name: T.startNewConfirm }))

    await waitFor(() => {
      expect(callsTo(fetchMock, API_PATHS.startNew)).toHaveLength(1)
    })
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding')
    })
    const sent = callsTo(fetchMock, API_PATHS.startNew)[0]![1]!
    expect(new Headers(sent.headers).get('Content-Type')).toBe(
      'application/json',
    )
    expect(sent.body).toBe('{}')
  })

  it('cancels start new account and stays on the screen', async () => {
    const { fetchMock } = openRestore()
    await findScreen('AUTH-004')
    await screen.findByText(T.restoreTitle)

    fireEvent.click(screen.getByRole('button', { name: T.startNewAction }))

    expect(await screen.findByText(T.startNewConfirmTitle)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '취소' }))

    await waitFor(() => {
      expect(screen.queryByText(T.startNewConfirmTitle)).toBeNull()
    })
    expect(callsTo(fetchMock, API_PATHS.startNew)).toHaveLength(0)
  })

  it('goes to / on close without calling the logout API (no session here)', async () => {
    const { fetchMock, router } = openRestore()
    await findScreen('AUTH-004')
    await screen.findByText(T.restoreTitle)

    fireEvent.click(screen.getByRole('button', { name: '닫기' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/')
    })
    expect(callsTo(fetchMock, API_PATHS.logout)).toHaveLength(0)
  })

  it('renders error state and retries recovery info fetch', async () => {
    let failed = true
    openRestore({
      [`GET ${API_PATHS.recoveryInfo}`]: () =>
        failed ? apiError('UNKNOWN', 500) : json(defaultInfo),
    })
    expect(await screen.findByText('다시 시도')).toBeTruthy()

    failed = false
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))

    expect(await screen.findByText(T.restoreTitle)).toBeTruthy()
    expect(screen.getByText('송예림')).toBeTruthy()
  })

  it('goes to / from the error screen on 나가기 without calling the logout API', async () => {
    const { fetchMock, router } = openRestore({
      [`GET ${API_PATHS.recoveryInfo}`]: () => apiError('UNKNOWN', 500),
    })
    expect(await screen.findByText('다시 시도')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: T.leave }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/')
    })
    expect(callsTo(fetchMock, API_PATHS.logout)).toHaveLength(0)
  })

  describe('when the recovery cookie is gone or the account is not restorable', () => {
    const cookieInvalid = () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'UNAUTHENTICATED',
            message: 'x',
            details: [
              { field: 'request', reason: 'RESTORATION_COOKIE_INVALID' },
            ],
          },
        }),
        { status: 401 },
      )
    const notRestorable = () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'STATE_CONFLICT',
            message: 'x',
            details: [{ field: 'request', reason: 'NOT_RESTORABLE' }],
          },
        }),
        { status: 409 },
      )
    const anonymous = {
      [`GET ${API_PATHS.me}`]: () => apiError('UNAUTHENTICATED', 401),
    }

    it('tells the user and goes to / when the info request finds the cookie invalid', async () => {
      const { router } = openRestore({
        ...anonymous,
        [`GET ${API_PATHS.recoveryInfo}`]: cookieInvalid,
      })
      expect(await screen.findByText(T.restoreExpired)).toBeTruthy()
      await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    })

    it('does not start a token renewal for the recovery 401', async () => {
      const { fetchMock } = openRestore({
        [`GET ${API_PATHS.recoveryInfo}`]: cookieInvalid,
      })
      expect(await screen.findByText(T.restoreExpired)).toBeTruthy()
      // The choice cookie is not a session, so a 401 here is final.
      expect(callsTo(fetchMock, API_PATHS.tokenRenewal)).toHaveLength(0)
    })

    it('tells the user and goes to / when restoring finds the cookie invalid', async () => {
      const { router } = openRestore({
        ...anonymous,
        [`POST ${API_PATHS.restore}`]: cookieInvalid,
      })
      await screen.findByText(T.restoreTitle)
      fireEvent.click(screen.getByRole('button', { name: T.restoreAction }))
      expect(await screen.findByText(T.restoreExpired)).toBeTruthy()
      await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    })

    it.each([
      ['an unlisted code', 'NOT_RESTORABLE'],
      ['STATE_CONFLICT', 'STATE_CONFLICT'],
    ])(
      'shows only the recovery message, no global error, for a 409 with %s',
      async (_, code) => {
        // The global error toast animates; jsdom has no Web Animations API.
        Element.prototype.getAnimations = () => []
        openRestore({
          ...anonymous,
          [`POST ${API_PATHS.restore}`]: () =>
            new Response(JSON.stringify({ error: { code, message: 'x' } }), {
              status: 409,
            }),
        })
        await screen.findByText(T.restoreTitle)
        fireEvent.click(screen.getByRole('button', { name: T.restoreAction }))
        await screen.findByText(T.notRestorable)
        // A negative check passes before the response is handled: only look after the toast.
        expect(screen.queryByText(COPY.unknownError)).toBeNull()
        expect(screen.queryByText(COPY.stateConflictTitle)).toBeNull()
      },
    )

    it('shows a separate message and goes to / on 409 STATE_CONFLICT with reason NOT_RESTORABLE', async () => {
      const { router } = openRestore({
        ...anonymous,
        [`POST ${API_PATHS.restore}`]: notRestorable,
      })
      await screen.findByText(T.restoreTitle)
      fireEvent.click(screen.getByRole('button', { name: T.restoreAction }))
      expect(await screen.findByText(T.notRestorable)).toBeTruthy()
      await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    })
  })

  describe('shell', () => {
    const signedIn = {
      [`GET ${API_PATHS.me}`]: () =>
        json({ ...user, onboardingRequired: false }),
    }

    it('hides the main menu for a signed-in account', async () => {
      openRestore(signedIn)
      await screen.findByText(T.restoreTitle)
      expect(screen.queryByLabelText('주 메뉴')).toBeNull()
    })

    it('still shows the choice when memberships fail to load', async () => {
      // The global error toast animates; jsdom has no Web Animations API.
      Object.defineProperty(Element.prototype, 'getAnimations', {
        value: () => [],
        configurable: true,
      })
      openRestore({
        ...signedIn,
        [`GET ${API_PATHS.memberships}`]: () => apiError('UNKNOWN', 500),
      })
      await screen.findByText(T.restoreTitle)
      await new Promise((r) => setTimeout(r, 100))
      expect(screen.getByText(T.restoreTitle)).toBeTruthy()
    })
  })
})
