import { NextResponse, type NextRequest } from 'next/server'

import { safeReturnTo } from '@/lib/auth0/oidc'
import { siteURL } from '@/utilities/getURL'

// GET /unete — the "create your edition" door. Same flow as /entrar, opening Auth0 on its sign-up screen.
export function GET(request: NextRequest) {
  const volver = safeReturnTo(request.nextUrl.searchParams.get('volver') ?? '/')
  const target = siteURL('/entrar')
  target.searchParams.set('registro', '1')
  target.searchParams.set('volver', volver)
  return NextResponse.redirect(target, 303)
}
