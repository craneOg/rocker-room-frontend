import { describe, expect, it } from 'vitest'
import headers from '../../public/_headers?raw'

describe('public/_headers CSP', () => {
  it('has no unsafe-inline and three style hashes', () => {
    expect(headers).not.toContain('unsafe-inline')
    expect(headers).toContain("script-src 'self'")
    expect(headers.match(/'sha256-[A-Za-z0-9+/]+='/g)).toHaveLength(3)
  })

  it('blocks framing and restricts every fallback', () => {
    const csp = (headers.split('Content-Security-Policy:')[1] ?? '').trim()
    const directives = csp.split(';').map((directive) => directive.trim())
    expect(directives).toEqual(
      expect.arrayContaining([
        "default-src 'self'",
        "script-src 'self'",
        "img-src 'self' data: https:",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ]),
    )
    // vite.config.ts reads everything after the CSP name, so it must stay the last line.
    expect(csp).not.toContain('\n')
  })

  it('sends X-Frame-Options and HSTS for this host only', () => {
    expect(headers).toMatch(/^ {2}X-Frame-Options: DENY$/m)
    expect(headers).toMatch(
      /^ {2}Strict-Transport-Security: max-age=31536000$/m,
    )
  })
})
