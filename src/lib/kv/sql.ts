// The site's small key-value data (cortes, editions, sign-in handoffs, locks, read counters) lives in Payload's own
// Postgres, in a schema of its own (`kv`, created by migration 20261206_kv_store), beside the CMS tables but never
// among them: Payload's dev-mode schema push and Supabase's public API only look at `public`.
//
// 6 Dec 2026: it used to live in Upstash Redis, from before the Oracle VM; that database was suspended for its
// bandwidth (every page view downloaded the stored edition), which took the cortes feed and feeder's campaign down.

export type Query = <Row = Record<string, unknown>>(text: string, values?: unknown[]) => Promise<{ rows: Row[] }>

type Pool = { query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }> }

let pool: null | Promise<Pool> = null

// Payload's pool, so the site holds one set of connections to the database (Supabase's pooler counts them).
// Imported lazily: payload's config imports half the site, and the specs never need a database.
const payloadPool = (): Promise<Pool> =>
  (pool ??= (async () => {
    const [{ getPayload }, { default: config }] = await Promise.all([import('payload'), import('@payload-config')])
    const payload = await getPayload({ config })
    return (payload.db as unknown as { pool: Pool }).pool
  })().catch((error) => {
    pool = null
    throw error
  }))

export const kvQuery: Query = async (text, values) => {
  const result = await (await payloadPool()).query(text, values)
  return result as { rows: never[] }
}

export const isKvConfigured = () => Boolean(process.env.DATABASE_URL)
