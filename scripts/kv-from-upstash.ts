// One-off, 6 Dec 2026: copies the cortes out of the old Upstash Redis database into Postgres (kv.entries), keeping each
// key's remaining lifetime. Only cortes are worth copying: editions, key checks and handoffs rebuild themselves.
//
//   UPSTASH_REDIS_REST_URL=… UPSTASH_REDIS_REST_TOKEN=… DATABASE_URL=… pnpm tsx scripts/kv-from-upstash.ts [--dry-run]
//
// Run it once Upstash answers again (the free plan's bandwidth resets monthly). Safe to repeat: a key Postgres already
// holds is left alone, so nothing the site wrote since the move is overwritten; the list of ids is merged, old first.
import 'dotenv/config'

import { createRequire } from 'node:module'

const PATTERN = process.env.KV_COPY_PATTERN || 'cortes:v1:*'
const TEN_YEARS_SECONDS = 60 * 60 * 24 * 3650
const dryRun = process.argv.includes('--dry-run')

const restURL = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/$/, '')
const token = process.env.UPSTASH_REDIS_REST_TOKEN
if (!restURL || !token || !process.env.DATABASE_URL) {
  console.error('UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN and DATABASE_URL are required.')
  process.exit(2)
}

const redis = async <T>(...args: Array<number | string>): Promise<T> => {
  const response = await fetch(restURL, {
    body: JSON.stringify(args),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    method: 'POST',
  })
  const body = (await response.json()) as { error?: string; result?: T }
  if (!response.ok || body.error) throw new Error(`Upstash ${args[0]}: ${response.status} ${body.error || ''}`)
  return body.result as T
}

const { Pool } = createRequire(createRequire(import.meta.url).resolve('@payloadcms/db-postgres'))('pg')
const pool = new Pool({ connectionString: process.env.DATABASE_URL })

let cursor = '0'
let copied = 0
let kept = 0
do {
  const [next, keys] = await redis<[string, string[]]>('SCAN', cursor, 'MATCH', PATTERN, 'COUNT', 200)
  cursor = next
  for (const key of keys) {
    const [value, ttl] = await Promise.all([redis<null | string>('GET', key), redis<number>('TTL', key)])
    if (value === null) continue
    const seconds = ttl > 0 ? ttl : TEN_YEARS_SECONDS
    if (dryRun) {
      console.log(`would copy ${key} (${value.length} bytes, ${seconds}s left)`)
      copied++
      continue
    }
    if (key.endsWith(':index')) {
      // The list of corte ids: the old ones first, then whatever the site added since the move, each id once.
      const { rows } = await pool.query('SELECT value FROM kv.entries WHERE key = $1', [key])
      const merged = [...new Set([...(JSON.parse(value) as string[]), ...(JSON.parse(rows[0]?.value || '[]') as string[])])]
      await pool.query(
        `INSERT INTO kv.entries (key, value, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [key, JSON.stringify(merged), seconds],
      )
      copied++
      continue
    }
    const { rowCount } = await pool.query(
      `INSERT INTO kv.entries (key, value, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))
       ON CONFLICT (key) DO NOTHING`,
      [key, value, seconds],
    )
    if (rowCount) copied++
    else kept++
  }
} while (cursor !== '0')

await pool.end()
console.log(`${dryRun ? 'Would copy' : 'Copied'} ${copied} key(s) matching ${PATTERN}; ${kept} already in Postgres, left alone.`)
