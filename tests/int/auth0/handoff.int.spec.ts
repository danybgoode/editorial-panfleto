import { describe, expect, it } from 'vitest'

import {
  approveHandoff,
  claimHandoff,
  newCode,
  parkSession,
  splitPair,
  startHandoff,
  storeTransaction,
  takeTransaction,
} from '@/lib/auth0/handoff'
import type { EditionStore } from '@/lib/personalized/store'

const memoryStore = (): EditionStore => {
  const values = new Map<string, string>()
  return {
    acquireLock: async () => 'owner',
    del: async (key) => void values.delete(key),
    get: async (key) => values.get(key) ?? null,
    releaseLock: async () => undefined,
    set: async (key, value) => void values.set(key, value),
  }
}

const session = { created: false, sealed: 'sealed-session' }

describe('app sign-in handoff', () => {
  it('releases the session only after the sheet confirms, and only to the app that started it, once', async () => {
    const store = memoryStore()
    const { code, cookie: appCookie, id } = await startHandoff(store, '/lector')
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}$/)

    expect(await claimHandoff(store, appCookie)).toEqual({ kind: 'waiting', status: 'pending' })

    const confirm = await parkSession(store, id, session)
    expect(confirm).toBeTruthy()
    // Signed in, not yet confirmed: still not released.
    expect(await claimHandoff(store, appCookie)).toEqual({ kind: 'waiting', status: 'signed' })

    expect(await approveHandoff(store, confirm!)).toBe(true)
    expect(await claimHandoff(store, appCookie)).toEqual({ kind: 'ready', returnTo: '/lector', session })
    // Single use.
    expect(await claimHandoff(store, appCookie)).toEqual({ kind: 'expired' })
  })

  it('an attacker who started the handoff cannot approve it without the sheet’s confirm token', async () => {
    const store = memoryStore()
    const { cookie: attackerCookie, id } = await startHandoff(store, '/')
    await parkSession(store, id, session) // the victim signed in through the attacker's link
    const [, attackerSecret] = splitPair(attackerCookie)!
    expect(await approveHandoff(store, `${id}.${attackerSecret}`)).toBe(false)
    expect(await approveHandoff(store, undefined)).toBe(false)
    expect(await claimHandoff(store, attackerCookie)).toEqual({ kind: 'waiting', status: 'signed' })
  })

  it('a wrong claim secret gets nothing, and a handoff parks only once', async () => {
    const store = memoryStore()
    const { id } = await startHandoff(store, '/')
    const confirm = await parkSession(store, id, session)
    await approveHandoff(store, confirm!)
    expect(await claimHandoff(store, `${id}.${'x'.repeat(43)}`)).toEqual({ kind: 'expired' })
    expect(await parkSession(store, id, session)).toBeNull()
  })

  it('keeps a transaction server-side for one read', async () => {
    const store = memoryStore()
    await storeTransaction(store, 'state-1', 'sealed-tx')
    expect(await takeTransaction(store, 'state-1')).toBe('sealed-tx')
    expect(await takeTransaction(store, 'state-1')).toBeNull()
  })

  it('codes avoid look-alike characters', () => {
    expect(newCode(Buffer.from([0, 1, 2, 30]))).not.toMatch(/[01OIL]/)
  })
})
