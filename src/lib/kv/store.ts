import type { EditionStore } from '@/lib/personalized/store'

import type { Query } from './sql'

// The EditionStore contract (personalized/store.ts) over kv.entries: one row per key, with an expiry. A row past its
// expiry reads as missing and is swept now and then, so nothing depends on the sweep running.
const SWEEP_CHANCE = 0.01

const newOwner = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`

export const postgresStore = (query: Query, { sweepChance = SWEEP_CHANCE } = {}): EditionStore => {
  const sweep = () =>
    Math.random() < sweepChance
      ? query('DELETE FROM kv.entries WHERE expires_at <= now()').catch(() => undefined)
      : undefined

  return {
    // Taken when the key is free or its holder's time is up; the row returned says we got it.
    acquireLock: async (key, ttlSeconds) => {
      const owner = newOwner()
      const { rows } = await query(
        `INSERT INTO kv.entries (key, value, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at
         WHERE kv.entries.expires_at <= now()
         RETURNING key`,
        [key, owner, ttlSeconds],
      )
      return rows.length ? owner : null
    },
    del: async (key) => {
      await query('DELETE FROM kv.entries WHERE key = $1', [key])
    },
    get: async (key) => {
      const { rows } = await query<{ value: string }>('SELECT value FROM kv.entries WHERE key = $1 AND expires_at > now()', [key])
      return rows[0]?.value ?? null
    },
    releaseLock: async (key, owner) => {
      await query('DELETE FROM kv.entries WHERE key = $1 AND value = $2', [key, owner])
    },
    set: async (key, value, ttlSeconds) => {
      await query(
        `INSERT INTO kv.entries (key, value, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
        [key, value, ttlSeconds],
      )
      await sweep()
    },
  }
}
