import { getEditionStore, type EditionStore } from '@/lib/personalized/store'

import { isDue, settle, type Corte } from './plan'
import type { Skip } from './telegram'

// Cortes live in the site's Upstash database: one key each, plus one list of ids, newest last. Written only by the
// tick (which holds the lock), by the owner's decision and by settle, which only turns a lapsed draft into a yes.
const TTL_SECONDS = 60 * 60 * 24 * 3650
const prefix = (environment = process.env.VERCEL_ENV || 'development') => `cortes:v1:${environment}`

export const isCorteId = (id: string) => /^\d{4}-\d{2}-\d{2}-(matutina|sobremesa|cierre|alcance-\d{4}|seccion-\d{4})$/.test(id)

export const corteStore = (store: EditionStore = getEditionStore()) => {
  const item = (id: string) => `${prefix()}:item:${id}`
  const index = `${prefix()}:index`
  const ids = async (): Promise<string[]> => JSON.parse((await store.get(index)) || '[]') as string[]
  const get = async (id: string): Promise<Corte | null> => {
    if (!isCorteId(id)) return null
    const raw = await store.get(item(id))
    return raw ? (JSON.parse(raw) as Corte) : null
  }
  const put = (corte: Corte) => store.set(item(corte.id), JSON.stringify(corte), TTL_SECONDS)

  return {
    add: async (corte: Corte) => {
      await put(corte)
      const known = await ids()
      if (!known.includes(corte.id)) await store.set(index, JSON.stringify([...known, corte.id]), TTL_SECONDS)
    },
    flag: async (name: string) => Boolean(await store.get(`${prefix()}:flag:${name}`)),
    get,
    lock: (seconds: number) => store.acquireLock(`${prefix()}:lock`, seconds),
    put,
    // Newest first.
    recent: async (count: number): Promise<Corte[]> => {
      const latest = (await ids()).slice(-count).reverse()
      return (await Promise.all(latest.map(get))).filter((corte): corte is Corte => corte !== null)
    },
    // Drafts nobody blocked in time become approved. Read again first, so a block that just landed wins.
    settle: async (cortes: Corte[], now: number) => {
      const settled: Corte[] = []
      const out = await Promise.all(
        cortes.map(async (corte) => {
          if (!isDue(corte, now)) return corte
          const fresh = await get(corte.id)
          if (!fresh || !isDue(fresh, now)) return fresh || corte
          const approved = settle(fresh, now)
          await put(approved)
          settled.push(approved)
          return approved
        }),
      )
      return { cortes: out, settled }
    },
    // The slots of a day that did not go out, kept for the night's summary.
    skips: async (day: string): Promise<Skip[]> => JSON.parse((await store.get(`${prefix()}:skips:${day}`)) || '[]') as Skip[],
    addSkip: async (day: string, skip: Skip) => {
      const key = `${prefix()}:skips:${day}`
      const known = JSON.parse((await store.get(key)) || '[]') as Skip[]
      await store.set(key, JSON.stringify([...known, skip]), 3 * 86_400)
    },
    setFlag: (name: string, seconds = TTL_SECONDS) => store.set(`${prefix()}:flag:${name}`, '1', seconds),
  }
}

export const publishedCortes = async (count: number) => {
  try {
    // Drafts and blocked ones come in between (up to nine cortes a day): asking for one still looks at the last dozen.
    return (await corteStore().recent(Math.max(12, Math.ceil(count * 2.5)))).filter((c) => c.status === 'approved').slice(0, count)
  } catch (error) {
    console.error('[cortes] store unavailable', { message: String(error) })
    return []
  }
}
