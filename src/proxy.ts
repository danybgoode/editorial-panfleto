import { NextResponse, type NextRequest } from 'next/server'

import { MODE_COOKIE, readMode, routeFor } from '@/lib/lector/river'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'

// The front page's forks, and the sections'. `/` opens the reading mode used last (Portada or Lector), and a signed-in reader
// gets their own version of either: /tu-edicion (their Portada) or /lector/tuyo (their Lector). Everyone
// else gets the static, cached pages untouched — the matcher only fires when one of the two cookies is
// present, so an anonymous first visit never runs this at all.
export function proxy(request: NextRequest) {
  const signedIn = Boolean(resolvePersonalizedReader(request.cookies.get(SESSION_COOKIE)?.value))
  const target = routeFor(request.nextUrl.pathname, {
    mode: readMode(request.cookies.get(MODE_COOKIE)?.value),
    signedIn,
  })
  if (!target) return NextResponse.next()

  const response = NextResponse.rewrite(new URL(target, request.url))
  response.headers.set('Cache-Control', 'private, no-store, max-age=0, must-revalidate')
  return response
}

export const config = {
  // Must stay literals: Next reads this statically. The cookies are SESSION_COOKIE and MODE_COOKIE.
  matcher: [
    { has: [{ key: 'panfleto_edicion', type: 'cookie' }], source: '/' },
    { has: [{ key: 'panfleto_modo', type: 'cookie' }], source: '/' },
    { has: [{ key: 'panfleto_edicion', type: 'cookie' }], source: '/lector' },
    // Section pages are static for everyone; a signed-in reader's go to their own edition's (lib/lector/river.ts).
    { has: [{ key: 'panfleto_edicion', type: 'cookie' }], source: '/sections/:slug' },
  ],
}
