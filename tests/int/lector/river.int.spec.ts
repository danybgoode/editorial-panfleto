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

  it('sends a signed-in reader to their own section, and leaves everyone else on the static page', () => {
    expect(routeFor('/sections/tecnologia', { mode: 'portada', signedIn: true })).toBe('/tu-edicion/seccion/tecnologia')
    expect(routeFor('/sections/tecnologia/', { mode: 'lector', signedIn: true })).toBe('/tu-edicion/seccion/tecnologia')
    expect(routeFor('/sections/tecnologia', { mode: 'portada', signedIn: false })).toBeNull()
    expect(routeFor('/sections/a/b', { mode: 'portada', signedIn: true })).toBeNull()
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

describe('mergeRivers', () => {
  it('interleaves both sources newest first and caps the length', async () => {
    const { mergeRivers, RIVER_LIMIT } = await import('@/lib/lector/sources')
    const a = [item('2026-12-01T10:00:00Z', 'a1'), item('2026-11-30T10:00:00Z', 'a2')]
    const h = [{ ...item('2026-12-01T12:00:00Z', 'h1'), external: true }]
    expect(mergeRivers(a, h).map((i) => i.key)).toEqual(['h1', 'a1', 'a2'])
    const many = Array.from({ length: RIVER_LIMIT + 5 }, (_, i) => item(new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), `m${i}`))
    expect(mergeRivers(many)).toHaveLength(RIVER_LIMIT)
  })
})

describe('makeExcerpt', () => {
  it('drops bare URLs so a summary never carries one unbreakable word', async () => {
    const { makeExcerpt } = await import('@/lib/personalized/ranking')
    expect(
      makeExcerpt('<p>https://www.nytimes.com/2026/12/01/world/middleeast/israel-war-crimes-lebanon-un.html The United Nations said</p>'),
    ).toBe('The United Nations said')
    expect(makeExcerpt('Read more at http://a.mx/x and later')).toBe('Read more at and later')
  })
})
