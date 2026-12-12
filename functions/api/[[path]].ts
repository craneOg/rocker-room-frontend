/**
 * Cloudflare Pages Function: forwards every /api/* request to the backend, so the
 * browser only ever talks to one origin (cookies, Origin checks and CSP stay same-site).
 *
 * Pages project → Settings → Variables:
 * - API_ORIGIN (required): backend base URL, e.g. https://api.example.kro.kr (no trailing slash).
 *   Workers cannot fetch a bare IP address, so this has to be a host name.
 * - PROXY_SECRET (optional): sent as X-Proxy-Secret, so nginx can refuse requests that
 *   did not come through this proxy.
 */

type Env = { API_ORIGIN?: string; PROXY_SECRET?: string }

type Context = { request: Request; env: Env }

// Hop-by-hop headers and headers the proxy sets itself.
const DROPPED_REQUEST_HEADERS = [
  'host',
  'connection',
  'x-forwarded-for',
  'x-forwarded-proto',
  'x-forwarded-host',
  'x-real-ip',
  'x-proxy-secret',
]

export function buildUpstreamRequest(request: Request, env: Env): Request {
  const origin = env.API_ORIGIN?.replace(/\/+$/, '')
  if (!origin) throw new Error('API_ORIGIN is not set')

  const incoming = new URL(request.url)
  const target = new URL(incoming.pathname + incoming.search, origin)

  const headers = new Headers(request.headers)
  for (const name of DROPPED_REQUEST_HEADERS) headers.delete(name)
  const clientIp = request.headers.get('cf-connecting-ip')
  if (clientIp) headers.set('X-Forwarded-For', clientIp)
  headers.set('X-Forwarded-Proto', incoming.protocol.replace(':', ''))
  headers.set('X-Forwarded-Host', incoming.host)
  if (env.PROXY_SECRET) headers.set('X-Proxy-Secret', env.PROXY_SECRET)

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
  return new Request(target, {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    // Kakao login answers with 302s: hand them to the browser instead of following them here.
    redirect: 'manual',
    // Needed by Node's fetch for streamed bodies; ignored by Workers.
    ...(hasBody ? { duplex: 'half' } : {}),
  } as RequestInit)
}

export async function onRequest({ request, env }: Context): Promise<Response> {
  let upstream: Request
  try {
    upstream = buildUpstreamRequest(request, env)
  } catch {
    return new Response('API proxy is not configured', { status: 500 })
  }
  try {
    // Status, body and every Set-Cookie header pass through unchanged.
    return await fetch(upstream)
  } catch {
    return new Response('API server is unreachable', { status: 502 })
  }
}
