import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { API_PATHS } from '../shared/api/assumptions'
import { COPY } from '../shared/ui/copy'
import { json, renderApp, setupDom, stubApi } from '../test/harness'

const { boom } = vi.hoisted(() => ({
  boom: () => {
    throw new Error('boom')
  },
}))
// One screen under each top-level route: lazy /auth/complete and the AppShell tree.
vi.mock('../features/auth/AuthComplete', () => ({ AuthComplete: boom }))
vi.mock('../features/auth/LoginScreen', () => ({ LoginScreen: boom }))
vi.mock('../features/home/Home', () => ({ Home: boom }))

setupDom()

describe('route error screen', () => {
  it.each(['/auth/complete', '/'])(
    'replaces a crashed screen in Korean (%s)',
    async (path) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      stubApi({ [`GET ${API_PATHS.me}`]: () => json({}, 401) })
      renderApp(path)

      // Wait on the button: a toast can carry the same sentence before the screen loads.
      expect(
        await screen.findByRole('button', { name: COPY.retry }),
      ).toBeTruthy()
      expect(screen.getByRole('button', { name: COPY.goHome })).toBeTruthy()
      expect(screen.queryByText(/Unexpected Application Error/)).toBeNull()
    },
  )

  it('keeps the menu when a screen inside the shell crashes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubApi({
      [`GET ${API_PATHS.me}`]: () =>
        json({ id: '1', name: '송예림', onboardingRequired: false }),
      [`GET ${API_PATHS.memberships}`]: () =>
        json({
          items: [
            {
              id: 'm1',
              clubId: '10',
              club: { id: '10', name: '크레인', status: 'ACTIVE' },
              role: 'MEMBER',
              status: 'ACTIVE',
            },
          ],
        }),
    })
    renderApp('/clubs/10')

    expect(await screen.findByRole('button', { name: COPY.retry })).toBeTruthy()
    expect(screen.getByRole('complementary', { name: '주 메뉴' })).toBeTruthy()
  })
})
