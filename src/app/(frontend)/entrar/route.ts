import { NextResponse, type NextRequest } from 'next/server'

import {
  authorizeUrl,
  getAuth0Config,
  newTransaction,
  sealTransaction,
  TX_COOKIE,
  TX_MAX_AGE_SECONDS,
} from '@/lib/auth0/oidc'
import { isHandoffId, readHandoff, storeTransaction } from '@/lib/auth0/handoff'
import { getUsableSessionSecret, isPersonalizedEditionEnabled } from '@/lib/personalized/resolver'
import { getEditionStore } from '@/lib/personalized/store'
import { getServerSideURL } from '@/utilities/getURL'

// GET /entrar[?volver=/path][&registro=1] — starts sign-in (or sign-up) with Auth0. /unete is the sign-up
// door; both land back on /auth/callback.
export async function GET(request: NextRequest) {
  const config = getAuth0Config()
  const secret = getUsableSessionSecret()
  if (!isPersonalizedEditionEnabled() || !config || !secret) {
    console.error('[entrar] sign-in is not configured')
    return NextResponse.redirect(new URL('/tu-edicion/conectar?error=config', request.url), 303)
  }

  const params = request.nextUrl.searchParams
  // The installed app's sign-in (lib/auth0/handoff.ts): only a live, unused handoff may ride along.
  const app = params.get('app')
  let handoff: string | undefined
  if (app) {
    if (!isHandoffId(app) || (await readHandoff(getEditionStore(), app))?.status !== 'pending') {
      return NextResponse.redirect(new URL('/tu-edicion/conectar?error=vencido', request.url), 303)
    }
    handoff = app
  }
  const tx = newTransaction(params.get('volver') ?? '/', Date.now(), handoff)
  const redirectUri = `${getServerSideURL()}/auth/callback`

  const response = NextResponse.redirect(
    authorizeUrl(config, tx, redirectUri, { signup: params.get('registro') === '1' }),
    303,
  )
  const sealedTx = sealTransaction(tx, secret)
  // A handoff's sign-in may finish in a browser sheet without this cookie: keep the transaction server-side too.
  if (handoff) await storeTransaction(getEditionStore(), tx.state, sealedTx)
  response.cookies.set(TX_COOKIE, sealedTx, {
    httpOnly: true,
    maxAge: TX_MAX_AGE_SECONDS,
    path: '/auth',
    // Lax so the cookie survives Auth0's top-level redirect back to us.
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  })
  response.headers.set('Cache-Control', 'no-store')
  return response
}
