// Where a reader's derived edition lives between views (fluxonline personalized-edition D5), and the site's other small
// data (cortes, sign-in handoffs, locks): Payload's Postgres, schema `kv` (lib/kv). Unlike Next's data cache it survives
// a deploy and has a lock primitive. Editions are derived and disposable: deleting one costs a rebuild. Cortes are not.
// Without a database (the specs) an in-process store stands in.

import { postgresStore } from '@/lib/kv/store'
import { isKvConfigured, kvQuery } from '@/lib/kv/sql'

export type EditionStore = {
  // Resolves to an owner token when the lock was taken, null when someone else holds it.
  acquireLock: (key: string, ttlSeconds: number) => Promise<null | string>
  del: (key: string) => Promise<void>
  get: (key: string) => Promise<null | string>
  // Releases the lock only if `owner` still holds it, so a slow refresh can't drop a newer one's lock.
  releaseLock: (key: string, owner: string) => Promise<void>
  set: (key: string, value: string, ttlSeconds: number) => Promise<void>
}

const newOwner = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`

export const createMemoryStore = (clock: () => number = Date.now): EditionStore => {
  const values = new Map<string, { expiresAt: number; value: string }>()
  const read = (key: string) => {
    const item = values.get(key)
    if (!item) return null
    if (item.expiresAt <= clock()) {
      values.delete(key)
      return null
    }
    return item.value
  }

  return {
    acquireLock: async (key, ttlSeconds) => {
      if (read(key) !== null) return null
      const owner = newOwner()
      values.set(key, { expiresAt: clock() + ttlSeconds * 1000, value: owner })
      return owner
    },
    del: async (key) => {
      values.delete(key)
    },
    get: async (key) => read(key),
    releaseLock: async (key, owner) => {
      if (read(key) === owner) values.delete(key)
    },
    set: async (key, value, ttlSeconds) => {
      if (values.size > 1000) for (const stale of [...values.keys()]) read(stale)
      values.set(key, { expiresAt: clock() + ttlSeconds * 1000, value })
    },
  }
}

// Tries the database; when it fails, carries on with this instance's memory. Only for what is disposable (editions,
// key checks): 6 Dec 2026, the store refused every read and each page view rebuilt the reader's whole day inline.
// Never for cortes or handoffs, which must be shared by every instance or fail loudly.
export const withMemoryFallback = (primary: EditionStore, memory: EditionStore, onError: (error: unknown) => void): EditionStore => {
  const either =
    <A extends unknown[], R>(op: (store: EditionStore) => (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await op(primary)(...args)
      } catch (error) {
        onError(error)
        return op(memory)(...args)
      }
    }
  return {
    acquireLock: either((store) => store.acquireLock),
    del: either((store) => store.del),
    get: either((store) => store.get),
    releaseLock: either((store) => store.releaseLock),
    set: either((store) => store.set),
  }
}

const globalForStore = globalThis as { __panfletoEditionStore?: EditionStore; __panfletoStoreWarnedAt?: number }

const memoryStore = () => (globalForStore.__panfletoEditionStore ??= createMemoryStore())

// At most one line a minute while the database is refusing.
const warn = (error: unknown) => {
  const now = Date.now()
  if (now - (globalForStore.__panfletoStoreWarnedAt || 0) < 60_000) return
  globalForStore.__panfletoStoreWarnedAt = now
  console.error('[store] database unavailable; editions live in this instance until it answers', { message: String(error) })
}

export const getEditionStore = ({ fallback = false }: { fallback?: boolean } = {}): EditionStore => {
  if (!isKvConfigured()) return memoryStore()
  const store = postgresStore(kvQuery)
  return fallback ? withMemoryFallback(store, memoryStore(), warn) : store
}
