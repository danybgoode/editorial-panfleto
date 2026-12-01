import { describe, expect, it } from 'vitest'

import { groupRiverByDay, readMode, routeFor } from '@/lib/lector/river'

const item = (publishedAt: string, key = publishedAt) => ({
  href: '/x',
  key,
  publishedAt,
  source: 'S',
  title: 'T',
})

describe('routeFor: where / and /lector really go', () => {
  it('anonymous: / is the static Portada unless they last chose Lector', () => {
    expect(routeFor('/', { mode: 'portada', signedIn: false })).toBeNull()
    expect(routeFor('/', { mode: 'lector', signedIn: false })).toBe('/lector')
    expect(routeFor('/lector', { mode: 'portada', signedIn: false })).toBeNull()
  })

  it('signed in: both modes become the reader’s own', () => {
    expect(routeFor('/', { mode: 'portada', signedIn: true })).toBe('/tu-edicion')
    expect(routeFor('/', { mode: 'lector', signedIn: true })).toBe('/lector/tuyo')
    expect(routeFor('/lector', { mode: 'portada', signedIn: true })).toBe('/lector/tuyo')
  })

  it('never touches other paths', () => {
    expect(routeFor('/articles/x', { mode: 'lector', signedIn: true })).toBeNull()
  })

  it('an unknown mode value is Portada', () => {
    expect(readMode('lector')).toBe('lector')
    expect(readMode('LECTOR')).toBe('portada')
    expect(readMode(undefined)).toBe('portada')
  })
})

describe('groupRiverByDay', () => {
  // 2026-12-01 12:00 in Mexico City (UTC-6).
  const now = Date.parse('2026-12-01T18:00:00Z')

  it('labels today and yesterday in Mexico City time, keeping order', () => {
    const days = groupRiverByDay(
      [
        item('2026-12-01T17:00:00Z', 'a'),
        item('2026-12-01T05:59:00Z', 'b'), // 23:59 on Nov 30 in Mexico City
        item('2026-11-29T15:00:00Z', 'c'),
      ],
      now,
    )
    expect(days.map((d) => d.label)).toEqual(['Hoy', 'Ayer', expect.stringContaining('29')])
    expect(days.map((d) => d.items.map((i) => i.key))).toEqual([['a'], ['b'], ['c']])
  })

  it('skips items with an unreadable date', () => {
    expect(groupRiverByDay([item('nope')], now)).toEqual([])
  })
})
