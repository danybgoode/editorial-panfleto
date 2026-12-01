import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

import { createRemoteJWKSet, jwtVerify } from 'jose'

// Sign-in for panfleto.com.mx (Panfleto consolidation P2): OpenID Connect authorization code + PKCE against
// the Auth0 tenant the reader already uses, so one Auth0 session opens both panfleto.com.mx and
// app.panfleto.com.mx. The Auth0 identity is then exchanged for the reader account and its key
// (lib/auth0/account.ts), and the existing sealed session (lib/personalized/session.ts) carries that key.

export type Auth0Config = { clientId: string; clientSecret: string; domain: string }

export const getAuth0Config = (): Auth0Config | null => {
  const domain = process.env.AUTH0_DOMAIN?.trim()
  const clientId = process.env.AUTH0_CLIENT_ID?.trim()
  const clientSecret = process.env.AUTH0_CLIENT_SECRET?.trim()
  return domain && clientId && clientSecret ? { clientId, clientSecret, domain } : null
}

export const issuerFor = (config: Auth0Config) => `https://${config.domain}/`

// ── The sign-in transaction: what must survive the round trip to Auth0 ─────────────────────────────────
// Carried in a short-lived, HMAC-signed cookie. Nothing in it is secret from the browser that started the
// flow; it only has to be unforgeable and bound to that browser.

export const TX_COOKIE = 'panfleto_auth_tx'
export const TX_MAX_AGE_SECONDS = 10 * 60

export type SignInTransaction = {
  // Set when the installed app started this sign-in (lib/auth0/handoff.ts).
  handoff?: string
  issuedAt: number
  nonce: string
  returnTo: string
  state: string
  verifier: string
}

const b64url = (buf: Buffer) => buf.toString('base64url')
const sign = (payload: string, secret: string) =>
  createHmac('sha256', `panfleto-auth-tx:${secret}`).update(payload).digest('base64url')

export const newTransaction = (returnTo: string, now = Date.now(), handoff?: string): SignInTransaction => ({
  ...(handoff ? { handoff } : {}),
  issuedAt: now,
  nonce: b64url(randomBytes(16)),
  returnTo: safeReturnTo(returnTo),
  state: b64url(randomBytes(16)),
  verifier: b64url(randomBytes(32)),
})

export const sealTransaction = (tx: SignInTransaction, secret: string) => {
  const payload = b64url(Buffer.from(JSON.stringify(tx), 'utf8'))
  return `${payload}.${sign(payload, secret)}`
}

export const openTransaction = (
  value: string | undefined,
  secret: string,
  now = Date.now(),
): SignInTransaction | null => {
  if (!value || !secret) return null
  const [payload, mac, extra] = value.split('.')
  if (!payload || !mac || extra !== undefined) return null
  const expected = Buffer.from(sign(payload, secret))
  const given = Buffer.from(mac)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  try {
    const tx = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SignInTransaction
    if (typeof tx.issuedAt !== 'number' || now - tx.issuedAt > TX_MAX_AGE_SECONDS * 1000) return null
    if (![tx.nonce, tx.state, tx.verifier, tx.returnTo].every((v) => typeof v === 'string')) return null
    if (tx.handoff !== undefined && typeof tx.handoff !== 'string') return null
    return { ...tx, returnTo: safeReturnTo(tx.returnTo) }
  } catch {
    return null
  }
}

// Only a path on this site: never `//evil.example` or `https://…`, which would make sign-in an open redirect.
export const safeReturnTo = (value: string | null | undefined) =>
  typeof value === 'string' && /^\/(?![/\\])[^\s]*$/.test(value) ? value : '/'

export const codeChallenge = (verifier: string) =>
  createHash('sha256').update(verifier).digest('base64url')

export const authorizeUrl = (
  config: Auth0Config,
  tx: SignInTransaction,
  redirectUri: string,
  options: { signup?: boolean } = {},
) => {
  const url = new URL(`https://${config.domain}/authorize`)
  url.search = new URLSearchParams({
    client_id: config.clientId,
    code_challenge: codeChallenge(tx.verifier),
    code_challenge_method: 'S256',
    nonce: tx.nonce,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state: tx.state,
    ui_locales: 'es',
    ...(options.signup ? { screen_hint: 'signup' } : {}),
  }).toString()
  return url.toString()
}

export const logoutUrl = (config: Auth0Config, returnTo: string) => {
  const url = new URL(`https://${config.domain}/v2/logout`)
  url.search = new URLSearchParams({ client_id: config.clientId, returnTo }).toString()
  return url.toString()
}

export type VerifiedIdentity = { email: string; emailVerified: boolean; name?: string; sub: string }

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>()
const jwksFor = (config: Auth0Config) => {
  const key = config.domain
  let jwks = jwksCache.get(key)
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${config.domain}/.well-known/jwks.json`))
    jwksCache.set(key, jwks)
  }
  return jwks
}

// Exchanges the code and verifies the ID token (signature, issuer, audience, expiry, nonce).
export const completeSignIn = async (
  config: Auth0Config,
  code: string,
  tx: SignInTransaction,
  redirectUri: string,
): Promise<VerifiedIdentity> => {
  const res = await fetch(`https://${config.domain}/oauth/token`, {
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      code_verifier: tx.verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    }),
    cache: 'no-store',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`token exchange: HTTP ${res.status}`)
  const { id_token: idToken } = (await res.json()) as { id_token?: string }
  if (!idToken) throw new Error('token exchange: no id_token')

  const { payload } = await jwtVerify(idToken, jwksFor(config), {
    audience: config.clientId,
    issuer: issuerFor(config),
  })
  if (payload.nonce !== tx.nonce) throw new Error('id_token nonce mismatch')
  if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
    throw new Error('id_token without sub or email')
  }

  return {
    email: payload.email,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    sub: payload.sub,
  }
}
