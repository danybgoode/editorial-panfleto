import { NextResponse, type NextRequest } from 'next/server'

import { HANDOFF_COOKIE, HANDOFF_TTL_SECONDS, startHandoff } from '@/lib/auth0/handoff'
import { safeReturnTo } from '@/lib/auth0/oidc'
import { isPersonalizedEditionEnabled } from '@/lib/personalized/resolver'
import { getEditionStore } from '@/lib/personalized/store'
import { siteURL } from '@/utilities/getURL'

// POST /auth/app/start — the installed app begins a sign-in handoff (lib/auth0/handoff.ts). Same-origin only.
// The claim secret goes into an httpOnly cookie in the app's own jar; the app gets the id (for the sign-in URL)
// and the code it shows.
export async function POST(request: NextRequest) {
  if (!isPersonalizedEditionEnabled() || request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }
  const body = (await request.json().catch(() => ({}))) as { registro?: unknown; volver?: unknown }
  const returnTo = safeReturnTo(typeof body.volver === 'string' ? body.volver : '/')

  const { code, cookie, id } = await startHandoff(getEditionStore(), returnTo)
  const url = siteURL('/entrar')
  url.searchParams.set('app', id)
  url.searchParams.set('volver', returnTo)
  if (body.registro === true) url.searchParams.set('registro', '1')

  const response = NextResponse.json({ code, url: `${url.pathname}${url.search}` })
  response.cookies.set(HANDOFF_COOKIE, cookie, {
    httpOnly: true,
    maxAge: HANDOFF_TTL_SECONDS,
    path: '/auth/app',
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  })
  response.headers.set('Cache-Control', 'no-store')
  return response
}
