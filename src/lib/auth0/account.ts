import type { VerifiedIdentity } from './oidc'

// Exchanges a verified Auth0 identity for the reader account behind it and a key to read it with. The
// other side is fluxonline's /api/accounts/session, on the reader's host, which finds, links or creates the
// Miniflux user and mints (or reuses) its panfleto.com.mx key. Server to server: the bearer never leaves here.

export type ReaderAccount = { created: boolean; token: string; userId: number; username: string }

export type AccountOutcome =
  | { account: ReaderAccount; kind: 'ok' }
  | { kind: 'email_unverified' | 'linked_elsewhere' | 'unavailable' }

export const requestReaderAccount = async (identity: VerifiedIdentity): Promise<AccountOutcome> => {
  const url = process.env.ACCOUNTS_URL?.trim()
  const key = process.env.ACCOUNTS_CONNECTOR_KEY?.trim()
  if (!url || !key) {
    console.error('[entrar] ACCOUNTS_URL or ACCOUNTS_CONNECTOR_KEY is not set')
    return { kind: 'unavailable' }
  }

  try {
    const res = await fetch(url, {
      body: JSON.stringify({
        email: identity.email,
        email_verified: identity.emailVerified,
        // New accounts pick their sources on /bienvenida instead of receiving the fixed starter list.
        starter: false,
        sub: identity.sub,
      }),
      cache: 'no-store',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
    })

    if (res.status === 409) {
      const { error } = (await res.json().catch(() => ({}))) as { error?: string }
      if (error === 'email_unverified' || error === 'linked_elsewhere') return { kind: error }
    }
    if (!res.ok) {
      console.error('[entrar] accounts answered', res.status)
      return { kind: 'unavailable' }
    }

    const body = (await res.json()) as Partial<ReaderAccount>
    if (typeof body.token !== 'string' || typeof body.userId !== 'number' || typeof body.username !== 'string') {
      console.error('[entrar] accounts answered without an account')
      return { kind: 'unavailable' }
    }
    return {
      account: { created: body.created === true, token: body.token, userId: body.userId, username: body.username },
      kind: 'ok',
    }
  } catch (error) {
    console.error('[entrar] accounts unreachable', { message: String(error) })
    return { kind: 'unavailable' }
  }
}
