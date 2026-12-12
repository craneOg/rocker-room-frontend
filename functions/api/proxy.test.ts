// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildUpstreamRequest, onRequest } from './[[path]].ts'

const env = { API_ORIGIN: 'https://api.example.com/' }

afterEach(() => vi.unstubAllGlobals())

describe('buildUpstreamRequest', () => {
  it('keeps the path and query and points at API_ORIGIN', () => {
    const req = new Request('https://rockerroom.kro.kr/api/v1/clubs?page=2')
    const up = buildUpstreamRequest(req, env)
    expect(up.url).toBe('https://api.example.com/api/v1/clubs?page=2')
    expect(up.redirect).toBe('manual')
  })

  it('passes cookies and Origin, and replaces forwarding headers', () => {
    const req = new Request('https://rockerroom.kro.kr/api/v1/auth/refresh', {
      method: 'POST',
      headers: {
        Cookie: '__Secure-rr_rt=abc',
        Origin: 'https://rockerroom.kro.kr',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Forwarded-For': '6.6.6.6',
        'X-Proxy-Secret': 'forged',
        'CF-Connecting-IP': '1.2.3.4',
      },
      body: '{}',
    })
    const up = buildUpstreamRequest(req, { ...env, PROXY_SECRET: 's3cret' })
    expect(up.headers.get('cookie')).toBe('__Secure-rr_rt=abc')
    expect(up.headers.get('origin')).toBe('https://rockerroom.kro.kr')
    expect(up.headers.get('x-requested-with')).toBe('XMLHttpRequest')
    expect(up.headers.get('x-forwarded-for')).toBe('1.2.3.4')
    expect(up.headers.get('x-forwarded-proto')).toBe('https')
    expect(up.headers.get('x-proxy-secret')).toBe('s3cret')
  })

  it('does not send a forged X-Proxy-Secret when none is configured', () => {
    const req = new Request('https://rockerroom.kro.kr/api/v1/me', {
      headers: { 'X-Proxy-Secret': 'forged' },
    })
    expect(buildUpstreamRequest(req, env).headers.has('x-proxy-secret')).toBe(
      false,
    )
  })
})

describe('onRequest', () => {
  it('answers 500 when API_ORIGIN is missing', async () => {
    const res = await onRequest({
      request: new Request('https://rockerroom.kro.kr/api/v1/me'),
      env: {},
    })
    expect(res.status).toBe(500)
  })

  it('returns the upstream response as is, redirects included', async () => {
    const upstream = new Response(null, {
      status: 302,
      headers: { Location: 'https://kauth.kakao.com/oauth/authorize' },
    })
    const fetchMock = vi.fn().mockResolvedValue(upstream)
    vi.stubGlobal('fetch', fetchMock)
    const res = await onRequest({
      request: new Request(
        'https://rockerroom.kro.kr/api/v1/auth/kakao/authorize',
      ),
      env,
    })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toContain('kauth.kakao.com')
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('answers 502 when the backend cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('down')))
    const res = await onRequest({
      request: new Request('https://rockerroom.kro.kr/api/v1/me'),
      env,
    })
    expect(res.status).toBe(502)
  })
})
