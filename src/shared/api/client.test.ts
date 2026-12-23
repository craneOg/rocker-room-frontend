import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_PATHS } from './assumptions'
import { api, configureClient, request, setSignedIn } from './client'
import { ApiError } from './errors'

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status })
const unauthenticated = () =>
  json(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } })

const fetchMock = vi.fn<typeof fetch>()
const onSessionExpired = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  configureClient({ onSessionExpired })
  setSignedIn(false)
})
afterEach(() => {
  fetchMock.mockReset()
  onSessionExpired.mockReset()
  vi.unstubAllGlobals()
  localStorage.clear()
})

const callsTo = (path: string) =>
  fetchMock.mock.calls.filter(([url]) => String(url).endsWith(path))
const headersOf = (call: Parameters<typeof fetch>) =>
  new Headers(call[1]?.headers)
const isRenewal = (url: unknown) => String(url).endsWith(API_PATHS.tokenRenewal)

describe('response parsing', () => {
  it('unwraps {data, meta} and sends cookies', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, { data: { id: '7' }, meta: { page: 1 } }),
    )
    const res = await request<{ id: string }>('/api/v1/x')
    expect(res).toEqual({ data: { id: '7' }, meta: { page: 1 } })
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe('include')
  })

  it('turns {error} into ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      json(422, {
        error: {
          code: 'RULE_VIOLATION',
          message: 'nope',
          details: [{ field: 'name', message: 'bad' }],
          requestId: 'r-1',
        },
      }),
    )
    const err = await api.get('/api/v1/x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({
      status: 422,
      code: 'RULE_VIOLATION',
      message: 'nope',
      requestId: 'r-1',
      details: [{ field: 'name', message: 'bad' }],
    })
  })

  it('maps unknown codes to UNKNOWN and network failure to NETWORK_ERROR', async () => {
    fetchMock.mockResolvedValueOnce(json(500))
    await expect(api.get('/a')).rejects.toMatchObject({
      code: 'UNKNOWN',
      status: 500,
    })
    fetchMock.mockRejectedValueOnce(new TypeError('failed'))
    await expect(api.get('/a')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
    })
  })
})

describe('multipart body', () => {
  it('sends FormData as is, without a JSON Content-Type', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { data: null }))
    const form = new FormData()
    form.append('file', new File(['x'], 'a.png'))
    await api.post('/up', form)
    const [call] = fetchMock.mock.calls
    expect(call![1]?.body).toBe(form)
    expect(headersOf(call!).has('Content-Type')).toBe(false)
    expect(headersOf(call!).has('X-Requested-With')).toBe(true)
  })
})

describe('X-Requested-With', () => {
  it('is attached to state-changing requests only', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(json(200, { data: null })),
    )
    await api.get('/g')
    await api.post('/p', { a: 1 })
    await api.delete('/d')
    const [get, post, del] = fetchMock.mock.calls
    expect(headersOf(get!).has('X-Requested-With')).toBe(false)
    expect(headersOf(post!).has('X-Requested-With')).toBe(true)
    expect(headersOf(del!).has('X-Requested-With')).toBe(true)
  })
})

describe('401 handling', () => {
  it('renews once for concurrent 401s and retries each request once', async () => {
    let renewed = false
    fetchMock.mockImplementation((url) => {
      if (isRenewal(url)) {
        renewed = true
        return Promise.resolve(json(200, { data: null }))
      }
      return Promise.resolve(
        renewed ? json(200, { data: 'ok' }) : unauthenticated(),
      )
    })
    const results = await Promise.all([
      api.get('/a'),
      api.get('/b'),
      api.get('/c'),
    ])
    expect(results).toEqual(['ok', 'ok', 'ok'])
    expect(callsTo(API_PATHS.tokenRenewal)).toHaveLength(1)
    expect(callsTo('/a')).toHaveLength(2)
    expect(
      headersOf(callsTo(API_PATHS.tokenRenewal)[0]!).has('X-Requested-With'),
    ).toBe(true)
    const renewal = callsTo(API_PATHS.tokenRenewal)[0]!
    expect(headersOf(renewal).get('Content-Type')).toBe('application/json')
    expect(renewal[1]?.body).toBe('{}')
    expect(onSessionExpired).not.toHaveBeenCalled()
  })

  it('signals session expiry once when renewal fails for a signed-in user', async () => {
    setSignedIn(true)
    fetchMock.mockImplementation(() => Promise.resolve(unauthenticated()))
    await expect(
      Promise.all([api.get('/a'), api.get('/b')]),
    ).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
    await expect(api.get('/c')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
    expect(callsTo(API_PATHS.tokenRenewal)).toHaveLength(2)
    expect(onSessionExpired).toHaveBeenCalledTimes(1)
  })

  it('keeps the session when renewal fails for a temporary reason', async () => {
    setSignedIn(true)
    fetchMock.mockImplementation((url) =>
      Promise.resolve(
        isRenewal(url)
          ? json(500, { error: { code: 'INTERNAL_ERROR', message: 'x' } })
          : unauthenticated(),
      ),
    )
    await expect(api.get('/api/v1/x')).rejects.toMatchObject({ status: 500 })

    fetchMock.mockImplementation((url) =>
      isRenewal(url)
        ? Promise.reject(new TypeError('offline'))
        : Promise.resolve(unauthenticated()),
    )
    await expect(api.get('/api/v1/x')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    })
    expect(onSessionExpired).not.toHaveBeenCalled()
  })

  it('stays silent on a first visit', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(unauthenticated()))
    await expect(api.get('/me')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
    expect(onSessionExpired).not.toHaveBeenCalled()
  })

  it('retries only once when the retried request is still 401', async () => {
    setSignedIn(true)
    fetchMock.mockImplementation((url) =>
      Promise.resolve(
        isRenewal(url) ? json(200, { data: null }) : unauthenticated(),
      ),
    )
    await expect(api.get('/a')).rejects.toBeInstanceOf(ApiError)
    expect(callsTo('/a')).toHaveLength(2)
    expect(callsTo(API_PATHS.tokenRenewal)).toHaveLength(1)
  })

  it('reuses a just-completed renewal for a late-arriving 401 without renewing again', async () => {
    // Scenario: request A and B fire concurrently (Promise.all).
    // Both initially get 401. The shared renewal succeeds.
    // Then a *third* standalone request C gets a 401 immediately after.
    // Because the previous renewal already incremented the generation,
    // C should retry once directly — no second renewal call.
    let renewed = 0
    fetchMock.mockImplementation((url) => {
      if (isRenewal(url)) {
        renewed++
        return Promise.resolve(json(200, { data: null }))
      }
      // All requests return 401 so we can observe retry behaviour.
      return Promise.resolve(unauthenticated())
    })

    // A+B: both get 401 → one renewal → both retry (still 401) → errors.
    setSignedIn(true)
    await expect(
      Promise.all([api.get('/a'), api.get('/b')]),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    expect(renewed).toBe(1)
    expect(callsTo(API_PATHS.tokenRenewal)).toHaveLength(1)

    // Now make C succeed on retry.
    fetchMock.mockImplementation((url) => {
      if (isRenewal(url)) {
        renewed++
        return Promise.resolve(json(200, { data: null }))
      }
      // The first call to /c returns 401; subsequent calls succeed.
      return callsTo('/c').length > 0
        ? Promise.resolve(json(200, { data: 'ok' }))
        : Promise.resolve(unauthenticated())
    })

    // C gets a 401 — renewal already happened, so it retries without renewing.
    const result = await api.get('/c')
    expect(result).toBe('ok')
    // Still only 1 renewal total (the generation guards against a second one).
    expect(callsTo(API_PATHS.tokenRenewal)).toHaveLength(1)
    expect(renewed).toBe(1)
  })
})

describe('token renewal across tabs', () => {
  // Each import after a module reset has its own state, like a separate tab.
  const openTab = async () => {
    vi.resetModules()
    const tab = await import('./client')
    tab.configureClient({ onSessionExpired })
    tab.setSignedIn(true)
    return tab.api
  }
  // Exclusive lock: callbacks of the same name run one after another.
  const stubLocks = () => {
    let last: Promise<unknown> = Promise.resolve()
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, run: () => Promise<unknown>) =>
          (last = last.then(run, run)),
      },
    })
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5))

  it('renews once when two tabs get a 401 at the same time', async () => {
    stubLocks()
    let renewals = 0
    fetchMock.mockImplementation(async (url) => {
      const before = renewals
      await tick()
      if (isRenewal(url)) {
        renewals++
        return json(200, { data: null })
      }
      return before > 0 ? json(200, { data: 'ok' }) : unauthenticated()
    })
    const [a, b] = [await openTab(), await openTab()]
    expect(await Promise.all([a.get('/a'), b.get('/b')])).toEqual(['ok', 'ok'])
    expect(renewals).toBe(1)
    expect(onSessionExpired).not.toHaveBeenCalled()
  })

  it('renews again for a 401 to a request sent after the last renewal', async () => {
    stubLocks()
    localStorage.setItem('tokenRenewedAt', String(Date.now() - 1))
    let renewed = false
    fetchMock.mockImplementation(async (url) => {
      if (isRenewal(url)) {
        renewed = true
        return json(200, { data: null })
      }
      return renewed ? json(200, { data: 'ok' }) : unauthenticated()
    })
    const tab = await openTab()
    expect(await tab.get('/a')).toBe('ok')
    expect(callsTo(API_PATHS.tokenRenewal)).toHaveLength(1)
  })

  it('renews although the stored renewal time is ahead of the clock', async () => {
    stubLocks()
    localStorage.setItem('tokenRenewedAt', String(Date.now() + 3_600_000))
    let renewed = false
    fetchMock.mockImplementation(async (url) => {
      if (isRenewal(url)) {
        renewed = true
        return json(200, { data: null })
      }
      return renewed ? json(200, { data: 'ok' }) : unauthenticated()
    })
    const tab = await openTab()
    expect(await tab.get('/a')).toBe('ok')
    expect(callsTo(API_PATHS.tokenRenewal)).toHaveLength(1)
  })

  // The real limit is 15 s; `name` is what the browser rejects with.
  const shortTimeout = (name: string) =>
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('t', name)), 5)
      return controller.signal
    })
  const untilAborted = (signal: AbortSignal) =>
    new Promise<never>((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason)),
    )

  // Chrome before 124 rejects a timed-out fetch with AbortError.
  it.each(['TimeoutError', 'AbortError'])(
    'gives up on a renewal that never answers (%s) and keeps the session',
    async (name) => {
      stubLocks()
      const timeout = shortTimeout(name)
      fetchMock.mockImplementation((url, init) =>
        isRenewal(url)
          ? untilAborted(init!.signal!)
          : Promise.resolve(unauthenticated()),
      )
      const tab = await openTab()
      await expect(tab.get('/a')).rejects.toMatchObject({
        code: 'NETWORK_ERROR',
      })
      expect(onSessionExpired).not.toHaveBeenCalled()
      timeout.mockRestore()
    },
  )

  it('treats a time limit hit while reading the body as a network error', async () => {
    stubLocks()
    const timeout = shortTimeout('TimeoutError')
    fetchMock.mockImplementation(async (url, init) => {
      if (!isRenewal(url)) return unauthenticated()
      const res = json(503)
      res.json = () => untilAborted(init!.signal!)
      return res
    })
    const tab = await openTab()
    await expect(tab.get('/a')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    })
    expect(onSessionExpired).not.toHaveBeenCalled()
    timeout.mockRestore()
  })

  it('renews when the stored renewal time was removed meanwhile', async () => {
    stubLocks()
    localStorage.setItem('tokenRenewedAt', '1')
    let renewed = false
    fetchMock.mockImplementation(async (url) => {
      if (isRenewal(url)) {
        renewed = true
        return json(200, { data: null })
      }
      if (renewed) return json(200, { data: 'ok' })
      localStorage.removeItem('tokenRenewedAt')
      return unauthenticated()
    })
    const tab = await openTab()
    expect(await tab.get('/a')).toBe('ok')
    expect(callsTo(API_PATHS.tokenRenewal)).toHaveLength(1)
  })
})
