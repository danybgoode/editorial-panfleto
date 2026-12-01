import { NextResponse, type NextRequest } from 'next/server'

import { clearReaderSession } from '@/lib/auth0/cookies'
import { getAuth0Config, logoutUrl } from '@/lib/auth0/oidc'
import { forgetEdition } from '@/lib/personalized/edition'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'
import { getEditionStore } from '@/lib/personalized/store'
import { getServerSideURL } from '@/utilities/getURL'

// POST /salir — signs the reader out of panfleto.com.mx and out of Auth0, so the next visitor on this
// browser doesn't walk straight back in through the shared sign-in. POST only: a link or <img> elsewhere
// can't sign anyone out.
export async function POST(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.redirect(new URL('/', request.url), 303)
  }

  const reader = resolvePersonalizedReader(request.cookies.get(SESSION_COOKIE)?.value)
  // The edition is derived and disposable; a reader who leaves shouldn't leave a copy of their day behind.
  if (reader) await forgetEdition(getEditionStore(), reader.userId).catch(() => undefined)

  // From the installed app, Auth0's logout page would open in a browser sheet with its own cookies: sign out of
  // the app and stay in it (components/App/AppSignIn.tsx marks those submissions).
  const fromApp = (await request.formData().catch(() => null))?.get('app') === '1'
  const config = getAuth0Config()
  const home = `${getServerSideURL()}/`
  const response = NextResponse.redirect(
    config && !fromApp ? logoutUrl(config, home) : new URL('/', request.url),
    303,
  )
  clearReaderSession(response)
  return response
}
