import { execSync } from 'node:child_process'

import { describe, expect, it } from 'vitest'

import { siteURL } from '@/utilities/getURL'

// Since Dec 2026 the site runs as a standalone server behind the VM's proxy, where `request.url` carries the
// server's bind address (https://0.0.0.0:3000). Redirects built from it sent readers nowhere (/unete → 0.0.0.0).
describe('route-handler redirects', () => {
  it('resolve against the public site, not the request', () => {
    const url = siteURL('/entrar?registro=1')
    expect(url.host).not.toBe('0.0.0.0:3000')
    expect(url.pathname).toBe('/entrar')
    expect(url.searchParams.get('registro')).toBe('1')
  })

  // proxy.ts is the exception: its rewrite must stay on the request's own origin to remain internal.
  it('never build a redirect URL from request.url', () => {
    const offenders = execSync(
      "grep -rnE 'new URL\\([^)]*,[[:space:]]*(request|req)\\.url' src --exclude=proxy.ts || true",
      { encoding: 'utf8' },
    ).trim()
    expect(offenders).toBe('')
  })
})
