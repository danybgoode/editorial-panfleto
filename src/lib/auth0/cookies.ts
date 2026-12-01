import type { NextResponse } from 'next/server'

import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, sealSession } from '@/lib/personalized/session'

import type { ReaderAccount } from './account'

// The header is static and cached for everyone, so it can't read the (httpOnly, sealed) session. This
// readable hint tells the browser "someone is signed in here" so the header can say Entrar or Salir. It
// carries no identity and grants nothing: every page that shows a reader's data opens the sealed cookie.
export const SIGNED_IN_HINT_COOKIE = 'panfleto_sesion'

const secure = process.env.NODE_ENV === 'production'

export const writeReaderSession = (response: NextResponse, account: ReaderAccount, secret: string) => {
  response.cookies.set(
    SESSION_COOKIE,
    sealSession(
      { issuedAt: Date.now(), key: account.token, userId: account.userId, username: account.username },
      secret,
    ),
    { httpOnly: true, maxAge: SESSION_MAX_AGE_SECONDS, path: '/', sameSite: 'lax', secure },
  )
  response.cookies.set(SIGNED_IN_HINT_COOKIE, '1', {
    httpOnly: false,
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: '/',
    sameSite: 'lax',
    secure,
  })
}

export const clearReaderSession = (response: NextResponse) => {
  response.cookies.delete(SESSION_COOKIE)
  response.cookies.delete(SIGNED_IN_HINT_COOKIE)
}
