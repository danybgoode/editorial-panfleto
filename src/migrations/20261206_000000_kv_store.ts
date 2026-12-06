import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// The site's small key-value data, moved off Upstash Redis on 6 Dec 2026 (lib/kv/sql.ts). A schema of its own: Payload's
// dev-mode push and Supabase's public API only look at `public`, so neither sees nor drops these tables.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE SCHEMA IF NOT EXISTS kv;

    CREATE TABLE IF NOT EXISTS kv.entries (
      key text PRIMARY KEY,
      value text NOT NULL,
      expires_at timestamptz NOT NULL
    );
    CREATE INDEX IF NOT EXISTS entries_expires_at_idx ON kv.entries (expires_at);

    CREATE TABLE IF NOT EXISTS kv.counters (
      bucket text NOT NULL,
      member text NOT NULL,
      score double precision NOT NULL DEFAULT 0,
      expires_at timestamptz NOT NULL,
      PRIMARY KEY (bucket, member)
    );
    CREATE INDEX IF NOT EXISTS counters_bucket_score_idx ON kv.counters (bucket, score DESC);
    CREATE INDEX IF NOT EXISTS counters_expires_at_idx ON kv.counters (expires_at);
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP SCHEMA IF EXISTS kv CASCADE;`)
}
