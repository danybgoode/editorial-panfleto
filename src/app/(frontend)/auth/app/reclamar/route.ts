import { NextResponse, type NextRequest } from 'next/server'

import { writeSealedSession } from '@/lib/auth0/cookies'
import { claimHandoff, HANDOFF_COOKIE } from '@/lib/auth0/handoff'
import { getEditionStore } from '@/lib/personalized/store'

// POST /auth/app/reclamar — the installed app asks whether its sign-in is done. When the sheet has confirmed,
// the session cookies are set here, in the app's own jar, and the handoff is gone.
export async function POST(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ status: 'expired' }, { status: 403 })
  }
  const outcome = await claimHandoff(getEditionStore(), request.cookies.get(HANDOFF_COOKIE)?.value)

  if (outcome.kind !== 'ready') {
    const response = NextResponse.json(
      outcome.kind === 'waiting' ? { status: outcome.status } : { status: 'expired' },
      { headers: { 'Cache-Control': 'no-store' } },
    )
    if (outcome.kind === 'expired') response.cookies.delete({ name: HANDOFF_COOKIE, path: '/auth/app' })
    return response
  }

  const response = NextResponse.json(
    { returnTo: outcome.session.created ? '/bienvenida' : outcome.returnTo, status: 'ok' },
    { headers: { 'Cache-Control': 'no-store' } },
  )
  writeSealedSession(response, outcome.session.sealed)
  response.cookies.delete({ name: HANDOFF_COOKIE, path: '/auth/app' })
  return response
}
