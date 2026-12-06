import { isKvConfigured, kvQuery, type Query } from './sql'

// Counters by bucket (a day's reads, a day's views): kv.counters, one row per (bucket, member), each expiring ttl after
// its last count (buckets are days, so that is the day's expiry in all but name). What Redis sorted sets did for
// "lo más leído" and the newsroom's trending.
export type Counters = {
  // Adds one to the member and keeps it for ttlSeconds from now.
  incr: (bucket: string, member: string, ttlSeconds: number) => Promise<void>
  // One member's count, summed over the buckets.
  score: (buckets: string[], member: string) => Promise<number>
  // The highest members of each bucket (up to `limit` per bucket), summed over the buckets.
  top: (buckets: string[], limit: number) => Promise<Map<string, number>>
}

export const postgresCounters = (query: Query): Counters => ({
  incr: async (bucket, member, ttlSeconds) => {
    await query(
      `INSERT INTO kv.counters (bucket, member, score, expires_at) VALUES ($1, $2, 1, now() + make_interval(secs => $3))
       ON CONFLICT (bucket, member) DO UPDATE SET score = kv.counters.score + 1, expires_at = EXCLUDED.expires_at`,
      [bucket, member, ttlSeconds],
    )
  },
  score: async (buckets, member) => {
    if (!buckets.length) return 0
    const { rows } = await query<{ total: null | number | string }>(
      'SELECT sum(score) AS total FROM kv.counters WHERE bucket = ANY($1) AND member = $2 AND expires_at > now()',
      [buckets, member],
    )
    return Number(rows[0]?.total || 0)
  },
  top: async (buckets, limit) => {
    const totals = new Map<string, number>()
    if (!buckets.length) return totals
    const { rows } = await query<{ member: string; score: number | string }>(
      `SELECT member, score FROM (
         SELECT member, score, row_number() OVER (PARTITION BY bucket ORDER BY score DESC) AS rank
         FROM kv.counters WHERE bucket = ANY($1) AND expires_at > now()
       ) ranked WHERE rank <= $2`,
      [buckets, limit],
    )
    for (const row of rows) totals.set(row.member, (totals.get(row.member) || 0) + Number(row.score))
    return totals
  },
})

// The site's counters, or null without a database (the specs), where counting is skipped.
export const getCounters = (): Counters | null => (isKvConfigured() ? postgresCounters(kvQuery) : null)
