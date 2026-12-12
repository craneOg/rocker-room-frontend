import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { API_PATHS } from '../../shared/api/assumptions'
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
import { COPY } from '../../shared/ui/copy'
import { MY_COPY as M } from '../my/copy'
import { AUTH_COPY as T } from './copy'

const user = (over = {}) => ({
  id: '1',
  name: '명혜성',
  handle: null,
  profileImageUrl: null,
  onboardingRequired: true,
  isSuperAdmin: false,
  ...over,
})

setupDom()

// The action sheet and dialogs animate; jsdom has no Web Animations API.
Object.defineProperty(Element.prototype, 'getAnimations', {
  value: () => [],
  configurable: true,
})

const handleInput = () => screen.getByPlaceholderText(T.handlePlaceholder)
const submit = () => screen.getByRole('button', { name: T.submit })
const agree = () => {
  fireEvent.click(screen.getByRole('checkbox', { name: T.agreeTerms }))
  fireEvent.click(screen.getByRole('checkbox', { name: T.agreePrivacy }))
}
const type = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } })

const photoInput = () => screen.getByTestId('photo-input')
const pickFile = (name = 'a.png', size = 10) => {
  const file = new File(['x'], name, { type: 'image/png' })
  Object.defineProperty(file, 'size', { value: size })
  fireEvent.change(photoInput(), { target: { files: [file] } })
}
const UPLOAD = {
  imageKey: 'tmp/users/1/k.png',
  previewUrl: 'https://cdn.test/k.png',
  purpose: 'USER_PROFILE',
}
const patchBody = (fetchMock: ReturnType<typeof stubApi>) =>
  JSON.parse(
    String(
      callsTo(fetchMock, API_PATHS.me).find(
        ([, i]) => i?.method === 'PATCH',
      )![1]!.body,
    ),
  ) as Record<string, unknown>
const fillAndSubmit = async () => {
  agree()
  type(handleInput(), 'rocker_01')
  await screen.findByText(T.handleAvailable)
  fireEvent.click(submit())
}

function openOnboarding(extra: Record<string, Route> = {}) {
  let me = user()
  const fetchMock = stubApi({
    [`GET ${API_PATHS.me}`]: () => json(me),
    [`GET ${API_PATHS.memberships}`]: () => json({ items: [] }),
    [`PATCH ${API_PATHS.me}`]: (_, init) => {
      const body = JSON.parse(String(init?.body)) as object
      me = user({ ...body, onboardingRequired: false })
      return json(me)
    },
    ...extra,
  })
  return { fetchMock, router: renderApp('/onboarding') }
}

describe('AUTH-002', () => {
  it('saves once when submitted again while saving', async () => {
    let finish: (r: Response) => void = () => {}
    const { fetchMock } = openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
      [`PATCH ${API_PATHS.me}`]: () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    })
    await findScreen('AUTH-002')
    agree()
    type(handleInput(), 'rocker_01')
    await waitFor(() =>
      expect((submit() as HTMLButtonElement).disabled).toBe(false),
    )
    const form = document.querySelector('form') as HTMLFormElement
    fireEvent.submit(form)
    await waitFor(() =>
      expect(callsTo(fetchMock, API_PATHS.me).length).toBeGreaterThan(1),
    )
    fireEvent.submit(form)
    await new Promise((r) => setTimeout(r))
    const patches = callsTo(fetchMock, API_PATHS.me).filter(
      ([, init]) => init?.method === 'PATCH',
    )
    expect(patches).toHaveLength(1)
    finish(json(user({ handle: 'rocker_01', onboardingRequired: false })))
  })

  it('shows the taken message and stays when the save answers 409 DUPLICATE', async () => {
    const { router } = openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
      [`PATCH ${API_PATHS.me}`]: () => apiError('DUPLICATE', 409),
    })
    await findScreen('AUTH-002')
    agree()
    type(handleInput(), 'rocker_01')
    await waitFor(() =>
      expect((submit() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(submit())
    expect(await screen.findByText(`* ${T.handleTaken}`)).toBeTruthy()
    expect(router.state.location.pathname).toBe('/onboarding')
    type(handleInput(), 'rocker_02')
    await waitFor(() =>
      expect(screen.queryByText(`* ${T.handleTaken}`)).toBeNull(),
    )
  })

  it('toggles a consent checkbox when its text is clicked', async () => {
    openOnboarding()
    await findScreen('AUTH-002')
    const box = screen.getByRole('checkbox', { name: T.agreeTerms })
    expect(box.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(screen.getByText(T.agreeTerms))
    expect(box.getAttribute('aria-checked')).toBe('true')
    expect(
      screen
        .getByRole('checkbox', { name: T.agreePrivacy })
        .getAttribute('aria-checked'),
    ).toBe('false')
  })

  it('clears a server field error once the input changes', async () => {
    openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
      [`PATCH ${API_PATHS.me}`]: () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'x',
              details: [{ field: 'handle', reason: 'INVALID_VALUE' }],
            },
          }),
          { status: 400 },
        ),
    })
    await findScreen('AUTH-002')
    agree()
    type(handleInput(), 'rocker_01')
    await waitFor(() =>
      expect((submit() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(submit())
    expect(
      await screen.findByText('* 입력한 내용을 확인해 주세요'),
    ).toBeTruthy()
    type(handleInput(), 'rocker_02')
    await waitFor(() =>
      expect(screen.queryByText('* 입력한 내용을 확인해 주세요')).toBeNull(),
    )
  })

  it('does not show a server field error for a value edited while saving', async () => {
    let finish: (r: Response) => void = () => {}
    const { fetchMock } = openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
      [`PATCH ${API_PATHS.me}`]: () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    })
    await findScreen('AUTH-002')
    agree()
    type(handleInput(), 'rocker_01')
    await waitFor(() =>
      expect((submit() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.submit(document.querySelector('form') as HTMLFormElement)
    await waitFor(() =>
      expect(
        callsTo(fetchMock, API_PATHS.me).filter(
          ([, init]) => init?.method === 'PATCH',
        ),
      ).toHaveLength(1),
    )

    type(handleInput(), 'rocker_02')
    finish(
      new Response(
        JSON.stringify({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'x',
            details: [{ field: 'handle', reason: 'INVALID_VALUE' }],
          },
        }),
        { status: 400 },
      ),
    )
    await new Promise((r) => setTimeout(r, 50))

    expect(screen.queryByText('* 입력한 내용을 확인해 주세요')).toBeNull()
  })

  it('leaves onboarding from the saved profile even if the /me refetch fails', async () => {
    let saved = false
    const { router } = openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
      [`GET ${API_PATHS.me}`]: () =>
        saved ? apiError('UNKNOWN', 500) : json(user()),
      [`PATCH ${API_PATHS.me}`]: () => {
        saved = true
        return json(user({ handle: 'rocker_01', onboardingRequired: false }))
      },
    })
    await findScreen('AUTH-002')
    agree()
    type(handleInput(), 'rocker_01')
    await waitFor(() =>
      expect((submit() as HTMLButtonElement).disabled).toBe(false),
    )

    fireEvent.click(submit())

    await waitFor(() => expect(router.state.location.pathname).toBe('/start'))
  })

  it('does not reset mutation state while save is pending', async () => {
    // Changing input during a pending save must not call save.reset(),
    // which would clear isPending and allow a duplicate submit.
    let finish: (r: Response) => void = () => {}
    const { fetchMock } = openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
      [`PATCH ${API_PATHS.me}`]: () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    })
    await findScreen('AUTH-002')
    agree()
    type(handleInput(), 'rocker_01')
    await waitFor(() =>
      expect((submit() as HTMLButtonElement).disabled).toBe(false),
    )

    // Submit, then immediately change name and handle while still pending.
    fireEvent.submit(document.querySelector('form') as HTMLFormElement)
    // Confirm the PATCH is in flight.
    await waitFor(() =>
      expect(
        callsTo(fetchMock, API_PATHS.me).filter(
          ([, init]) => init?.method === 'PATCH',
        ),
      ).toHaveLength(1),
    )

    const nameInput = screen.getByDisplayValue('명혜성')
    type(nameInput, '변경된이름')
    type(handleInput(), 'rocker_02')
    // Allow any microtasks to settle.
    await new Promise((r) => setTimeout(r))

    // Try submitting again — the isPending guard must still be in effect.
    fireEvent.submit(document.querySelector('form') as HTMLFormElement)
    await new Promise((r) => setTimeout(r))

    // Still exactly one PATCH — reset() was not called during pending.
    const patches = callsTo(fetchMock, API_PATHS.me).filter(
      ([, init]) => init?.method === 'PATCH',
    )
    expect(patches).toHaveLength(1)

    finish(new Response(null, { status: 204 }))
  })

  it('prefills the name and shows the first letter in the photo placeholder', async () => {
    openOnboarding()
    await findScreen('AUTH-002')
    expect(screen.getByDisplayValue('명혜성')).toBeTruthy()
    expect(screen.getByRole('img', { name: T.profilePhoto }).textContent).toBe(
      '명',
    )
  })

  it('validates the name (1-50) and the handle format', async () => {
    const { fetchMock } = openOnboarding()
    await findScreen('AUTH-002')

    const name = screen.getByDisplayValue('명혜성')
    type(name, '')
    expect(await screen.findByText(`* ${T.nameError}`)).toBeTruthy()
    type(name, 'a'.repeat(51))
    expect(screen.getByText(`* ${T.nameError}`)).toBeTruthy()
    type(name, '명혜성')
    expect(screen.queryByText(`* ${T.nameError}`)).toBeNull()

    for (const bad of [
      'abcd',
      'Abcde',
      'ab cde',
      'a'.repeat(31),
      '한글입니다다',
    ]) {
      type(handleInput(), bad)
      expect(screen.getByText(`* ${T.handleError}`)).toBeTruthy()
      expect(submit().hasAttribute('disabled')).toBe(true)
    }
    // Invalid formats never reach the availability API.
    expect(callsTo(fetchMock, API_PATHS.handleAvailability)).toHaveLength(0)
  })

  it('checks availability, then enables 시작하기 and submits {name, handle}', async () => {
    const { fetchMock, router } = openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
    })
    await findScreen('AUTH-002')
    agree()
    type(handleInput(), 'rocker_01')
    expect(screen.getByText(T.handleChecking)).toBeTruthy()
    expect(submit().hasAttribute('disabled')).toBe(true)
    expect(await screen.findByText(T.handleAvailable)).toBeTruthy()
    expect(submit().hasAttribute('disabled')).toBe(false)

    fireEvent.click(submit())
    await findScreen('AUTH-003')
    expect(router.state.location.pathname).toBe('/start')
    const [, init] = callsTo(fetchMock, API_PATHS.me).find(
      ([, i]) => i?.method === 'PATCH',
    )!
    expect(JSON.parse(String(init?.body))).toEqual({
      name: '명혜성',
      handle: 'rocker_01',
    })
  })

  it('keeps 시작하기 disabled until both terms are checked', async () => {
    const { fetchMock } = openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
    })
    await findScreen('AUTH-002')
    type(handleInput(), 'rocker_01')
    expect(await screen.findByText(T.handleAvailable)).toBeTruthy()
    const terms = () => screen.getByRole('checkbox', { name: T.agreeTerms })
    const privacy = () => screen.getByRole('checkbox', { name: T.agreePrivacy })
    expect(submit().hasAttribute('disabled')).toBe(true)

    fireEvent.click(terms())
    await waitFor(() =>
      expect(terms().getAttribute('aria-checked')).toBe('true'),
    )
    expect(submit().hasAttribute('disabled')).toBe(true)
    fireEvent.submit(document.querySelector('form') as HTMLFormElement)
    await new Promise((r) => setTimeout(r))
    expect(
      callsTo(fetchMock, API_PATHS.me).filter(([, i]) => i?.method === 'PATCH'),
    ).toHaveLength(0)

    fireEvent.click(privacy())
    await waitFor(() => expect(submit().hasAttribute('disabled')).toBe(false))

    fireEvent.click(terms())
    await waitFor(() => expect(submit().hasAttribute('disabled')).toBe(true))
  })

  it('does not send consent fields in the save request', async () => {
    const { fetchMock } = openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
    })
    await findScreen('AUTH-002')
    agree()
    type(handleInput(), 'rocker_01')
    await waitFor(() =>
      expect((submit() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(submit())
    await findScreen('AUTH-003')
    const [, init] = callsTo(fetchMock, API_PATHS.me).find(
      ([, i]) => i?.method === 'PATCH',
    )!
    expect(Object.keys(JSON.parse(String(init?.body)))).toEqual([
      'name',
      'handle',
    ])
  })

  it('keeps 시작하기 disabled for a taken handle', async () => {
    openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: false }),
    })
    await findScreen('AUTH-002')
    type(handleInput(), 'admin')
    expect(await screen.findByText(`* ${T.handleTaken}`)).toBeTruthy()
    expect(submit().hasAttribute('disabled')).toBe(true)
  })

  it('ignores a stale availability response for an older input', async () => {
    const pending: Record<string, (r: Response) => void> = {}
    openOnboarding({
      [`GET ${API_PATHS.handleAvailability}`]: (url) =>
        new Promise<Response>((resolve) => {
          const handle = new URL(url, 'http://x').searchParams.get('handle')!
          pending[handle] = resolve
        }) as unknown as Response,
    })
    await findScreen('AUTH-002')

    agree()
    type(handleInput(), 'abcde')
    await waitFor(() => expect(pending.abcde).toBeTruthy())
    type(handleInput(), 'abcdef')
    await waitFor(() => expect(pending.abcdef).toBeTruthy())

    pending.abcdef!(json({ available: true }))
    expect(await screen.findByText(T.handleAvailable)).toBeTruthy()
    // The older request now answers "taken": it must not replace the current result.
    pending.abcde!(json({ available: false }))
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getByText(T.handleAvailable)).toBeTruthy()
    expect(screen.queryByText(`* ${T.handleTaken}`)).toBeNull()
    expect(submit().hasAttribute('disabled')).toBe(false)
  })

  it('asks before leaving, then logs out and returns to /', async () => {
    let loggedOut = false
    const { fetchMock, router } = openOnboarding({
      [`GET ${API_PATHS.me}`]: () =>
        loggedOut ? apiError('UNAUTHENTICATED', 401) : json(user()),
      [`POST ${API_PATHS.logout}`]: () => {
        loggedOut = true
        return new Response(null, { status: 204 })
      },
    })
    await findScreen('AUTH-002')

    fireEvent.click(screen.getByRole('button', { name: '닫기' }))
    expect(await screen.findByText(T.leaveTitle)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: T.keepWriting }))
    await waitFor(() => expect(screen.queryByText(T.leaveTitle)).toBeNull())
    expect(callsTo(fetchMock, API_PATHS.logout)).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: '닫기' }))
    fireEvent.click(await screen.findByRole('button', { name: T.leave }))
    await findScreen('AUTH-001')
    expect(router.state.location.pathname).toBe('/')
    expect(callsTo(fetchMock, API_PATHS.logout)).toHaveLength(1)
    const sent = callsTo(fetchMock, API_PATHS.logout)[0]![1]!
    expect(new Headers(sent.headers).get('Content-Type')).toBe(
      'application/json',
    )
    expect(sent.body).toBe('{}')
  })

  describe('1 profile photo', () => {
    const available = {
      [`GET ${API_PATHS.handleAvailability}`]: () => json({ available: true }),
    }
    const uploads = {
      ...available,
      [`POST ${API_PATHS.profileImage}`]: () => json(UPLOAD, 201),
    }

    it('uploads a picked photo, shows it, and sends its key with 시작하기', async () => {
      const { fetchMock } = openOnboarding(uploads)
      await findScreen('AUTH-002')
      fireEvent.click(screen.getByRole('button', { name: M.addPhoto }))
      pickFile()

      await waitFor(() =>
        expect(
          document.querySelector('.profile-photo img')?.getAttribute('src'),
        ).toBe(UPLOAD.previewUrl),
      )
      const [, init] = callsTo(fetchMock, API_PATHS.profileImage)[0]!
      expect((init!.body as FormData).get('file')).toBeInstanceOf(File)
      await fillAndSubmit()
      await findScreen('AUTH-003')
      expect(patchBody(fetchMock)).toEqual({
        name: '명혜성',
        handle: 'rocker_01',
        profileImageUrl: UPLOAD.imageKey,
      })
    })

    it('refuses a file over 2MB with the 1-1 modal and uploads nothing', async () => {
      const { fetchMock } = openOnboarding(uploads)
      await findScreen('AUTH-002')
      pickFile('big.png', 2 * 1024 * 1024 + 1)

      await screen.findByText(M.fileTooLarge)
      fireEvent.click(screen.getByRole('button', { name: COPY.close }))
      expect(callsTo(fetchMock, API_PATHS.profileImage)).toHaveLength(0)
    })

    it('refuses an unsupported extension with the 1-2 modal and uploads nothing', async () => {
      const { fetchMock } = openOnboarding(uploads)
      await findScreen('AUTH-002')
      pickFile('anim.gif')

      await screen.findByText(M.unsupported)
      expect(callsTo(fetchMock, API_PATHS.profileImage)).toHaveLength(0)
    })

    it('with a photo, the pencil opens the sheet; 기본 이미지로 sends profileImageUrl: null', async () => {
      const { fetchMock } = openOnboarding({
        ...uploads,
        [`GET ${API_PATHS.me}`]: () =>
          json(user({ profileImageUrl: 'https://cdn.test/kakao.png' })),
      })
      await findScreen('AUTH-002')
      expect(
        document.querySelector('.profile-photo img')?.getAttribute('src'),
      ).toBe('https://cdn.test/kakao.png')

      fireEvent.click(screen.getByRole('button', { name: M.changePhoto }))
      fireEvent.click(
        await screen.findByRole('button', { name: M.defaultPhoto }),
      )
      await waitFor(() =>
        expect(document.querySelector('.profile-photo img')).toBeNull(),
      )
      await fillAndSubmit()
      await waitFor(() =>
        expect(
          callsTo(fetchMock, API_PATHS.me).some(
            ([, i]) => i?.method === 'PATCH',
          ),
        ).toBe(true),
      )
      expect(patchBody(fetchMock)).toEqual({
        name: '명혜성',
        handle: 'rocker_01',
        profileImageUrl: null,
      })
    })

    it('the sheet closes on 취소 without changing the photo', async () => {
      openOnboarding({
        ...uploads,
        [`GET ${API_PATHS.me}`]: () =>
          json(user({ profileImageUrl: 'https://cdn.test/kakao.png' })),
      })
      await findScreen('AUTH-002')
      fireEvent.click(screen.getByRole('button', { name: M.changePhoto }))
      fireEvent.click(await screen.findByRole('button', { name: COPY.cancel }))
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: COPY.cancel })).toBeNull(),
      )
      expect(
        document.querySelector('.profile-photo img')?.getAttribute('src'),
      ).toBe('https://cdn.test/kakao.png')
    })
  })
})
