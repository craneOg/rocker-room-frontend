import { describe, expect, it } from 'vitest'
import headers from '../../public/_headers?raw'

describe('public/_headers CSP', () => {
  it('has no unsafe-inline and three style hashes', () => {
    expect(headers).not.toContain('unsafe-inline')
    expect(headers).toContain("script-src 'self'")
    expect(headers.match(/'sha256-[A-Za-z0-9+/]+='/g)).toHaveLength(3)
  })
})
