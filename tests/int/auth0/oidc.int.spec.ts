import { describe, expect, it } from 'vitest'

import {
  authorizeUrl,
  codeChallenge,
  newTransaction,
  openTransaction,
  safeReturnTo,
  sealTransaction,
  TX_MAX_AGE_SECONDS,
} from '@/lib/auth0/oidc'

const SECRET = 's'.repeat(40)
const config = { clientId: 'client', clientSecret: 'secret', domain: 'auth.example.mx' }

describe('sign-in transaction', () => {
  it('round-trips and keeps the return path', () => {
    const tx = newTransaction('/tu-edicion', 1_000)
    expect(openTransaction(sealTransaction(tx, SECRET), SECRET, 2_000)).toEqual(tx)
  })

  it('refuses a tampered, foreign-secret or expired cookie', () => {
    const tx = newTransaction('/', 1_000)
    const sealed = sealTransaction(tx, SECRET)
    const [payload, mac] = sealed.split('.')
    const forged = Buffer.from(JSON.stringify({ ...tx, returnTo: '/x' })).toString('base64url')

    expect(openTransaction(`${forged}.${mac}`, SECRET, 2_000)).toBeNull()
    expect(openTransaction(`${payload}.${mac}`, 'o'.repeat(40), 2_000)).toBeNull()
    expect(openTransaction(sealed, SECRET, 1_000 + TX_MAX_AGE_SECONDS * 1000 + 1)).toBeNull()
    expect(openTransaction(undefined, SECRET)).toBeNull()
  })
})

describe('return path', () => {
  it('only ever returns to a path on this site', () => {
    expect(safeReturnTo('/tu-edicion?x=1')).toBe('/tu-edicion?x=1')
    expect(safeReturnTo('//evil.example')).toBe('/')
    expect(safeReturnTo('/\\evil.example')).toBe('/')
    expect(safeReturnTo('https://evil.example')).toBe('/')
    expect(safeReturnTo('/a b')).toBe('/')
    expect(safeReturnTo(null)).toBe('/')
  })
})

describe('authorize URL', () => {
  it('carries PKCE S256, state, nonce and the sign-up hint only when asked', () => {
    const tx = newTransaction('/')
    const url = new URL(authorizeUrl(config, tx, 'https://panfleto.example/auth/callback', { signup: true }))
    expect(url.origin).toBe('https://auth.example.mx')
    expect(url.searchParams.get('code_challenge')).toBe(codeChallenge(tx.verifier))
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('state')).toBe(tx.state)
    expect(url.searchParams.get('nonce')).toBe(tx.nonce)
    expect(url.searchParams.get('screen_hint')).toBe('signup')
    expect(new URL(authorizeUrl(config, tx, 'https://x/cb')).searchParams.has('screen_hint')).toBe(false)
  })
})
