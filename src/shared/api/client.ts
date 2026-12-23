import { API_PATHS, REQUESTED_WITH_HEADER } from './assumptions'
import { ApiError, parseErrorBody } from './errors'

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type RequestOptions = {
  method?: Method
  /** A FormData body is sent as multipart (the browser sets the Content-Type with its boundary). */
  body?: unknown
  query?: Record<string, string | number | boolean | undefined>
  signal?: AbortSignal
  /** A 401 is the final answer (no token renewal), e.g. an invalid login exchange. */
  skipRenewal?: boolean
}

export type ApiEnvelope<T> = { data: T; meta?: unknown }

/** Only `expired` ends the session; an ApiError is a temporary failure of the renewal itself. */
type RenewalResult = 'renewed' | 'expired' | ApiError

type ClientHooks = {
  /** Called once when token renewal fails for a user who had been signed in. */
  onSessionExpired: () => void
}

const baseUrl: string = import.meta.env.VITE_API_BASE_URL ?? ''
let hooks: ClientHooks = { onSessionExpired: () => {} }
let signedIn = false
let renewal: Promise<RenewalResult> | null = null
// Incremented each time token renewal succeeds. A late-arriving 401 whose
// request was sent before the last renewal can retry directly without
// starting another renewal.
let renewalGeneration = 0
// All tabs share the login cookies, so only one of them may renew at a time. The time of the last
// renewal is shared too: a tab that waited for the lock reuses it instead of renewing again.
const RENEWAL_LOCK = 'token-renewal'
const RENEWED_AT_KEY = 'tokenRenewedAt'
// A renewal that never answers would hold the lock, and with it every other tab.
const RENEWAL_TIMEOUT_MS = 15_000

/** Absolute URL for a full-page navigation to the API (respects VITE_API_BASE_URL). */
export const apiUrl = (path: string) => baseUrl + path

export function configureClient(next: ClientHooks) {
  hooks = next
}

/** Lets the client know whether a 401 means "session expired" or "first visit". */
export function setSignedIn(value: boolean) {
  signedIn = value
}

const isStateChanging = (method: Method) => method !== 'GET'

function buildUrl(path: string, query: RequestOptions['query']) {
  const url = baseUrl + path
  if (!query) return url
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined) params.set(k, String(v))
  }
  const qs = params.toString()
  return qs ? `${url}?${qs}` : url
}

async function send(path: string, opts: RequestOptions): Promise<Response> {
  const method = opts.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }
  const multipart = opts.body instanceof FormData
  if (opts.body !== undefined && !multipart)
    headers['Content-Type'] = 'application/json'
  if (isStateChanging(method)) Object.assign(headers, REQUESTED_WITH_HEADER)
  try {
    return await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      credentials: 'include',
      body:
        opts.body === undefined || multipart
          ? (opts.body as FormData | undefined)
          : JSON.stringify(opts.body),
      signal: opts.signal,
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'network error',
    })
  }
}

async function readJson(res: Response): Promise<unknown> {
  if (res.status === 204) return undefined
  try {
    return await res.json()
  } catch {
    return undefined
  }
}

// Only compared for equality, so a corrected system clock cannot fake a renewal.
function lastRenewedAt(): string | null {
  try {
    return localStorage.getItem(RENEWED_AT_KEY)
  } catch {
    return null
  }
}

function saveRenewedAt() {
  try {
    localStorage.setItem(RENEWED_AT_KEY, String(Date.now()))
  } catch {
    // storage unavailable: tabs still take turns, but each one renews
  }
}

async function renewOnce(seenAt: string | null): Promise<RenewalResult> {
  // Another tab renewed after our request was sent: its cookies are already in place.
  const current = lastRenewedAt()
  if (current !== null && current !== seenAt) return 'renewed'
  const signal = AbortSignal.timeout(RENEWAL_TIMEOUT_MS)
  const res = await send(API_PATHS.tokenRenewal, {
    method: 'POST',
    body: {},
    signal,
  })
  if (res.ok) {
    renewalGeneration++
    saveRenewedAt()
    return 'renewed'
  }
  if (res.status === 401) return 'expired'
  const body = await readJson(res)
  // The time limit can also cut off the body.
  signal.throwIfAborted()
  return parseErrorBody(res.status, body)
}

/**
 * Single-flight: concurrent 401s share one renewal request, across tabs too where the browser has
 * Web Locks. `seenAt` is the last renewal known when the request that got the 401 was sent.
 */
function renewToken(seenAt: string | null): Promise<RenewalResult> {
  renewal ??= (
    'locks' in navigator
      ? navigator.locks.request(RENEWAL_LOCK, () => renewOnce(seenAt))
      : renewOnce(seenAt)
  )
    // Anything else is the time limit: AbortError in Chrome before 124, or a cut-off body.
    .catch((e: unknown) =>
      e instanceof ApiError
        ? e
        : new ApiError({
            status: 0,
            code: 'NETWORK_ERROR',
            message: 'network error',
          }),
    )
    .finally(() => {
      renewal = null
    })
  return renewal
}

export async function request<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<ApiEnvelope<T>> {
  // Snapshot the generation before the first send so we can detect whether a
  // renewal already completed by the time our 401 comes back.
  const genBefore = renewalGeneration
  const seenAt = lastRenewedAt()
  let res = await send(path, opts)
  if (
    res.status === 401 &&
    !opts.skipRenewal &&
    path !== API_PATHS.tokenRenewal
  ) {
    if (renewalGeneration > genBefore) {
      // A renewal already completed while this request was in-flight.
      // Reuse that result — retry once without triggering another renewal.
      res = await send(path, opts)
    } else {
      const renewed = await renewToken(seenAt)
      if (renewed instanceof ApiError) throw renewed
      if (renewed === 'renewed') {
        res = await send(path, opts)
      }
    }
    if (res.status === 401) {
      if (signedIn) {
        signedIn = false
        hooks.onSessionExpired()
      }
    }
  }
  const body = await readJson(res)
  if (!res.ok) throw parseErrorBody(res.status, body)
  const envelope = (body ?? {}) as Partial<ApiEnvelope<T>>
  return { data: envelope.data as T, meta: envelope.meta }
}

export const api = {
  get: async <T>(
    path: string,
    opts?: Omit<RequestOptions, 'method' | 'body'>,
  ) => (await request<T>(path, { ...opts, method: 'GET' })).data,
  post: async <T>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, 'method' | 'body'>,
  ) => (await request<T>(path, { ...opts, method: 'POST', body })).data,
  put: async <T>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, 'method' | 'body'>,
  ) => (await request<T>(path, { ...opts, method: 'PUT', body })).data,
  patch: async <T>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, 'method' | 'body'>,
  ) => (await request<T>(path, { ...opts, method: 'PATCH', body })).data,
  delete: async <T>(
    path: string,
    opts?: Omit<RequestOptions, 'method' | 'body'>,
  ) => (await request<T>(path, { ...opts, method: 'DELETE' })).data,
}
