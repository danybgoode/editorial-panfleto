import { NextResponse, type NextRequest } from 'next/server'

import { clearReaderSession } from '@/lib/auth0/cookies'

// Reached when panfleto rejects the stored key (it was revoked in the reader's Settings → API Keys). A
// server component can't clear a cookie, so the edition page sends the reader here, and this sends them to
// sign in again, which mints a fresh key.
export function GET(request: NextRequest) {
  // Only our own redirect may sign a reader out: a cross-site link or <img> can't.
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.redirect(new URL('/', request.url), 303)
  }

  const response = NextResponse.redirect(
    new URL('/tu-edicion/conectar?error=token', request.url),
    303,
  )
  clearReaderSession(response)

  return response
}
