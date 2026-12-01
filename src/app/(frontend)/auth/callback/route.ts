import { NextResponse, type NextRequest } from 'next/server'

import { requestReaderAccount } from '@/lib/auth0/account'
import { writeReaderSession } from '@/lib/auth0/cookies'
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

  const tx = openTransaction(request.cookies.get(TX_COOKIE)?.value, secret)
  const code = params.get('code')
  if (!tx || !code || params.get('state') !== tx.state) return fail('vencido')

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

  // A brand-new account goes to its own edition; a returning reader goes back where they were.
  const destination = outcome.account.created ? '/tu-edicion?bienvenida=1' : tx.returnTo
  const response = NextResponse.redirect(new URL(destination, request.url), 303)
  writeReaderSession(response, outcome.account, secret)
  response.cookies.delete({ name: TX_COOKIE, path: '/auth' })
  response.headers.set('Cache-Control', 'no-store')
  return response
}
