import { getEditionStore, type EditionStore } from '@/lib/personalized/store'

import type { Corte } from './plan'

// Cortes live in the site's Upstash database: one key each, plus one list of ids, newest last. Written only by the
// tick (which holds the lock) and by the owner's decision, so the list never races.
const TTL_SECONDS = 60 * 60 * 24 * 3650
const prefix = (environment = process.env.VERCEL_ENV || 'development') => `cortes:v1:${environment}`

export const isCorteId = (id: string) => /^\d{4}-\d{2}-\d{2}-(matutina|sobremesa|cierre|alcance-\d{4})$/.test(id)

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
    setFlag: (name: string, seconds = TTL_SECONDS) => store.set(`${prefix()}:flag:${name}`, '1', seconds),
  }
}

export const publishedCortes = async (count: number) => {
  try {
    return (await corteStore().recent(Math.ceil(count * 2.5))).filter((c) => c.status === 'approved').slice(0, count)
  } catch (error) {
    console.error('[cortes] store unavailable', { message: String(error) })
    return []
  }
}
