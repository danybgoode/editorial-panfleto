import { NextResponse, type NextRequest } from 'next/server'

import { requestReaderAccount } from '@/lib/auth0/account'
import { sealReaderSession, writeReaderSession } from '@/lib/auth0/cookies'
import { CONFIRM_COOKIE, HANDOFF_TTL_SECONDS, parkSession, takeTransaction } from '@/lib/auth0/handoff'
import { getEditionStore } from '@/lib/personalized/store'
import { completeSignIn, getAuth0Config, openTransaction, TX_COOKIE } from '@/lib/auth0/oidc'
import { getUsableSessionSecret, isPersonalizedEditionEnabled } from '@/lib/personalized/resolver'
import { getServerSideURL } from '@/utilities/getURL'

// GET /auth/callback — Auth0 sends the reader back here. Verify the round trip, exchange the code for a
// verified identity, exchange that for the reader account and its key, and seal the session.
export async function GET(request: NextRequest) {
  const fail = (reason: string) => {
    const response = NextResponse.redirect(
      new URL(`/tu-edicion/conectar?error=${reason}`, request.url),
      303,
    )
    response.cookies.delete({ name: TX_COOKIE, path: '/auth' })
    return response
  }

  const config = getAuth0Config()
  const secret = getUsableSessionSecret()
  if (!isPersonalizedEditionEnabled() || !config || !secret) return fail('config')

  const params = request.nextUrl.searchParams
  // The reader cancelled or Auth0 refused (for example, an unverified email under a rule).
  if (params.get('error')) return fail(params.get('error') === 'access_denied' ? 'cancelado' : 'auth')

  const state = params.get('state')
  // The cookie normally; for the installed app's handoff, the server-side copy (the sheet may lack the cookie).
  const tx =
    openTransaction(request.cookies.get(TX_COOKIE)?.value, secret) ??
    (state ? openTransaction((await takeTransaction(getEditionStore(), state)) ?? undefined, secret) : null)
  const code = params.get('code')
  if (!tx || !code || state !== tx.state) return fail('vencido')

  let identity
  try {
    identity = await completeSignIn(config, code, tx, `${getServerSideURL()}/auth/callback`)
  } catch (error) {
    console.error('[entrar] sign-in did not verify', { message: String(error) })
    return fail('auth')
  }

  const outcome = await requestReaderAccount(identity)
  if (outcome.kind === 'email_unverified') return fail('verifica')
  if (outcome.kind === 'linked_elsewhere') return fail('vinculada')
  if (outcome.kind !== 'ok') return fail('caido')

  if (tx.handoff) {
    // Started in the installed app: park the session for the app to collect, after this sheet confirms the code.
    const sealed = sealReaderSession(outcome.account, secret)
    const confirm = await parkSession(getEditionStore(), tx.handoff, { created: outcome.account.created, sealed })
    if (!confirm) return fail('vencido')
    const response = NextResponse.redirect(new URL('/auth/app/confirmar', request.url), 303)
    response.cookies.set(CONFIRM_COOKIE, confirm, {
      httpOnly: true,
      maxAge: HANDOFF_TTL_SECONDS,
      path: '/auth/app',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    })
    response.cookies.delete({ name: TX_COOKIE, path: '/auth' })
    response.headers.set('Cache-Control', 'no-store')
    return response
  }

  // A brand-new account picks its sources first; a returning reader goes back where they were.
  const destination = outcome.account.created ? '/bienvenida' : tx.returnTo
  const response = NextResponse.redirect(new URL(destination, request.url), 303)
  writeReaderSession(response, outcome.account, secret)
  response.cookies.delete({ name: TX_COOKIE, path: '/auth' })
  response.headers.set('Cache-Control', 'no-store')
  return response
}
