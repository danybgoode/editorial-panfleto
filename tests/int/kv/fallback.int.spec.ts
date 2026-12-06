import { describe, expect, it, vi } from 'vitest'

import { createMemoryStore, withMemoryFallback, type EditionStore } from '@/lib/personalized/store'

const refusing: EditionStore = {
  acquireLock: () => Promise.reject(new Error('down')),
  del: () => Promise.reject(new Error('down')),
  get: () => Promise.reject(new Error('down')),
  releaseLock: () => Promise.reject(new Error('down')),
  set: () => Promise.reject(new Error('down')),
}

describe('withMemoryFallback', () => {
  it('serves from the database while it answers', async () => {
    const primary = createMemoryStore()
    const memory = createMemoryStore()
    const store = withMemoryFallback(primary, memory, () => undefined)
    await store.set('k', 'v', 60)
    expect(await primary.get('k')).toBe('v')
    expect(await memory.get('k')).toBeNull()
  })

  it('keeps editions in this instance when the database refuses, so a view does not rebuild the day every time', async () => {
    const onError = vi.fn()
    const store = withMemoryFallback(refusing, createMemoryStore(), onError)
    expect(await store.get('edition')).toBeNull()
    await store.set('edition', 'built once', 60)
    expect(await store.get('edition')).toBe('built once')
    const owner = await store.acquireLock('lock', 60)
    expect(owner).not.toBeNull()
    expect(await store.acquireLock('lock', 60)).toBeNull()
    expect(onError).toHaveBeenCalled()
  })
})
