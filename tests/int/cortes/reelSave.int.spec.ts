import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const puts: Array<{ key: string; size: number }> = []
vi.mock('@/lib/reels/storage', () => ({
  putReel: async (key: string, body: Buffer) => void puts.push({ key, size: body.length }),
  reelKey: (id: string, hash: string) => `reels/${id}-${hash}.mp4`,
  reelStorageReady: () => true,
}))

import { applyEdits, compose, reelHash, type CorteItem } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { createMemoryStore } from '@/lib/personalized/store'
import { reelJobAuthorized } from '@/lib/reels/auth'
import { saveReel } from '@/lib/reels/pipeline'

const BASE = 'https://panfleto.com.mx'
const NOW = Date.UTC(2026, 11, 6, 20, 50)
const item = (title: string): CorteItem => ({
  entryId: 1, outlets: [{ feedId: 1, name: 'Reforma' }, { feedId: 2, name: 'BBC' }], sourceName: 'Reforma', sourceUrl: 'https://x.example', title,
})
const alcance = compose({ at: '2026-12-06 14:50', base: BASE, createdAt: NOW, items: [item('Noruega cambia al comité del Nobel')], kind: 'alcance', writtenBy: 'model' })
const bytes = new Uint8Array([0, 0, 0, 24, ...Buffer.from('ftypmp42')])

describe('a reel the VM sends back', () => {
  beforeEach(() => void (puts.length = 0))

  it('is stored and pointed to when it is for the corte as it stands', async () => {
    const store = corteStore(createMemoryStore())
    await store.add(alcance)
    expect(await saveReel(store, { bytes, corteId: alcance.id, hash: reelHash(alcance) })).toBe('saved')
    expect(puts).toEqual([{ key: `reels/${alcance.id}-${reelHash(alcance)}.mp4`, size: bytes.length }])
    expect((await store.get(alcance.id))?.reel).toEqual({ hash: reelHash(alcance), key: puts[0].key, template: 'ultima-hora' })
  })

  it('is dropped when the owner edited the corte while it rendered, so the next job makes the new one', async () => {
    const store = corteStore(createMemoryStore())
    const oldHash = reelHash(alcance)
    await store.add(applyEdits(alcance, BASE, { texts: {}, titles: ['Noruega renueva al comité del Nobel de la Paz'] }))
    expect(await saveReel(store, { bytes, corteId: alcance.id, hash: oldHash })).toBe('stale')
    expect(puts).toEqual([])
  })

  it('is refused for a corte that is not there', async () => {
    expect(await saveReel(corteStore(createMemoryStore()), { bytes, corteId: alcance.id, hash: 'x' })).toBe('gone')
  })
})

describe('the reel job secret', () => {
  const secret = 'r'.repeat(40)
  const asked = (header?: string) =>
    reelJobAuthorized(new Request('https://panfleto.com.mx/cortes/reels/next', { headers: header ? { authorization: header } : {} }))
  afterEach(() => vi.unstubAllEnvs())

  it('lets in only the VM, and nobody while the secret is unset or too short', () => {
    vi.stubEnv('REELS_JOB_SECRET', secret)
    expect(asked(`Bearer ${secret}`)).toBe(true)
    expect(asked(`Bearer ${secret}x`)).toBe(false)
    expect(asked()).toBe(false)
    vi.stubEnv('REELS_JOB_SECRET', 'short')
    expect(asked('Bearer short')).toBe(false)
    vi.stubEnv('REELS_JOB_SECRET', '')
    expect(asked('Bearer ')).toBe(false)
  })
})
