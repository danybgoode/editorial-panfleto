import { createRequire } from 'node:module'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresCounters } from '@/lib/kv/counters'
import type { Query } from '@/lib/kv/sql'
import { postgresStore } from '@/lib/kv/store'
import { corteStore } from '@/lib/cortes/store'

// Against a real Postgres, only when KV_SPEC_DATABASE_URL names one (a throwaway database with migrations run), never
// the DATABASE_URL a developer's .env may point at production with.
const url = process.env.KV_SPEC_DATABASE_URL

describe.skipIf(!url)('kv on Postgres', () => {
  type Pool = { end: () => Promise<void>; query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }> }
  let pool: Pool
  let query: Query
  const prefix = `spec:${Date.now()}:`

  beforeAll(async () => {
    // pg comes with Payload's adapter; the site has no dependency of its own on it.
    const { Pool } = createRequire(createRequire(import.meta.url).resolve('@payloadcms/db-postgres'))('pg')
    pool = new Pool({ connectionString: url })
    query = ((text: string, values?: unknown[]) => pool.query(text, values)) as Query
  })

  afterAll(async () => {
    await pool.query("DELETE FROM kv.entries WHERE key LIKE $1", [`${prefix}%`])
    await pool.query("DELETE FROM kv.counters WHERE bucket LIKE $1", [`${prefix}%`])
    await pool.end()
  })

  it('gets what was set, until it expires', async () => {
    const store = postgresStore(query, { sweepChance: 0 })
    expect(await store.get(`${prefix}a`)).toBeNull()
    await store.set(`${prefix}a`, 'uno', 60)
    expect(await store.get(`${prefix}a`)).toBe('uno')
    await store.set(`${prefix}a`, 'dos', 60)
    expect(await store.get(`${prefix}a`)).toBe('dos')
    await store.set(`${prefix}gone`, 'x', -1)
    expect(await store.get(`${prefix}gone`)).toBeNull()
    await store.del(`${prefix}a`)
    expect(await store.get(`${prefix}a`)).toBeNull()
  })

  it('gives a lock to one holder at a time, and to the next once it lapses or is released', async () => {
    const store = postgresStore(query, { sweepChance: 0 })
    const key = `${prefix}lock`
    const owners = await Promise.all([1, 2, 3, 4, 5].map(() => store.acquireLock(key, 60)))
    const holders = owners.filter(Boolean)
    expect(holders).toHaveLength(1)
    await store.releaseLock(key, 'someone-else')
    expect(await store.acquireLock(key, 60)).toBeNull()
    await store.releaseLock(key, holders[0] as string)
    expect(await store.acquireLock(key, 60)).not.toBeNull()

    const lapsed = `${prefix}lapsed`
    expect(await store.acquireLock(lapsed, -1)).not.toBeNull()
    expect(await store.acquireLock(lapsed, 60)).not.toBeNull()
  })

  it('sweeps rows past their expiry', async () => {
    const store = postgresStore(query, { sweepChance: 1 })
    await store.set(`${prefix}stale`, 'x', -1)
    await store.set(`${prefix}fresh`, 'y', 60)
    const { rows } = await query<{ key: string }>('SELECT key FROM kv.entries WHERE key LIKE $1', [`${prefix}%`])
    expect(rows.map((row) => row.key)).not.toContain(`${prefix}stale`)
    expect(rows.map((row) => row.key)).toContain(`${prefix}fresh`)
  })

  it('counts by bucket, ranks the top of each and sums across buckets', async () => {
    const counters = postgresCounters(query)
    const today = `${prefix}day:2`
    const yesterday = `${prefix}day:1`
    for (const member of ['a', 'a', 'a', 'b', 'c', 'c']) await counters.incr(today, member, 60)
    for (const member of ['b', 'b', 'b', 'b']) await counters.incr(yesterday, member, 60)
    await counters.incr(today, 'old', -1)

    expect(Object.fromEntries(await counters.top([today, yesterday], 10))).toEqual({ a: 3, b: 5, c: 2 })
    expect(Object.fromEntries(await counters.top([today], 1))).toEqual({ a: 3 })
    expect(await counters.score([today, yesterday], 'b')).toBe(5)
    expect(await counters.score([today], 'old')).toBe(0)
    expect(await counters.top([], 5)).toEqual(new Map())
  })

  it('keeps cortes as the Redis store did', async () => {
    const env = process.env.VERCEL_ENV
    process.env.VERCEL_ENV = `${prefix}env`
    try {
      const cortes = corteStore(postgresStore(query, { sweepChance: 0 }))
      const corte = { createdAt: Date.now(), id: '2026-12-06-matutina', items: [], kind: 'matutina', status: 'approved' }
      await cortes.add(corte as never)
      await cortes.add(corte as never)
      expect((await cortes.recent(5)).map((c) => c.id)).toEqual(['2026-12-06-matutina'])
      expect(await cortes.lock(60)).not.toBeNull()
      expect(await cortes.lock(60)).toBeNull()
    } finally {
      process.env.VERCEL_ENV = env
      await query('DELETE FROM kv.entries WHERE key LIKE $1', [`cortes:v1:${prefix}%`])
    }
  })
})
