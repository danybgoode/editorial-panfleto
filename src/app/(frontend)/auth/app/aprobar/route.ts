import { NextResponse, type NextRequest } from 'next/server'

import { approveHandoff, CONFIRM_COOKIE } from '@/lib/auth0/handoff'
import { getEditionStore } from '@/lib/personalized/store'
import { siteURL } from '@/utilities/getURL'

// POST /auth/app/aprobar — the browser sheet that signed in confirms the code its app shows. Only that sheet
// holds the confirm token, so nobody else can release the session.
export async function POST(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.redirect(siteURL('/'), 303)
  }
  const ok = await approveHandoff(getEditionStore(), request.cookies.get(CONFIRM_COOKIE)?.value)
  const response = NextResponse.redirect(siteURL(ok ? '/auth/app/listo' : '/auth/app/listo?error=1'), 303)
  response.cookies.delete({ name: CONFIRM_COOKIE, path: '/auth/app' })
  return response
}
