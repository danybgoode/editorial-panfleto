import { describe, expect, it } from 'vitest'

import {
  compose, corteName, dueSlot, feedPosts, pickSection, settle, slotId, type Corte, type CorteItem,
} from '@/lib/cortes/plan'
import { isCorteId } from '@/lib/cortes/store'
import type { Edition, EditionStory } from '@/lib/personalized/ranking'

const BASE = 'https://panfleto.com.mx'
// Friday 4 Dec 2026, 12:50 in Mexico City (UTC-6): twenty minutes before the 13:10 section post.
const NOW = Date.UTC(2026, 11, 4, 18, 50)
const SATURDAY = Date.UTC(2026, 11, 5, 18, 50)

let n = 0
const story = (category: string, outlet: string, over: Partial<EditionStory> = {}): EditionStory => {
  n += 1
  return {
    category, comments: 0, commentsUrl: '', excerpt: '', feedId: n, feedTitle: outlet, id: 2000 + n,
    publishedAt: new Date(NOW - 3_600_000).toISOString(), readingTime: 3, score: 1 / n,
    sourceFeeds: [{ feedId: n, title: outlet }], sources: [`${outlet.toLowerCase().replace(/\s/g, '')}.com`],
    title: `Historia ${n} de ${category} en ${outlet}`, url: `https://example.com/${n}`, ...over,
  }
}
const section = (category: string, outlets: string[]) => ({ category, stories: outlets.map((o) => story(category, o)) })
const edition = (sections: Edition['sections']): Edition => ({
  clusterCount: 0, entryCount: 0, front: [], generatedAt: '', sections, storyCount: 0,
})
const item = (title: string): CorteItem => ({
  entryId: 1, outlets: [{ feedId: 1, name: 'Reforma' }, { feedId: 2, name: 'El País' }], sourceName: 'Reforma',
  sourceUrl: `https://example.com/${encodeURIComponent(title)}`, title,
})
const items = ['La UE abre otra investigación a la nube de Microsoft', 'Temor por OpenAI arrastra a las tecnológicas',
  'Lo que sabemos del nuevo chip de Apple'].map(item)

describe('the section of the day', () => {
  it('has two slots, at 13:10 and 18:10, each with its own id', () => {
    expect(dueSlot(NOW)?.kind).toBe('seccion')
    expect(dueSlot(Date.UTC(2026, 11, 5, 0, 0))?.kind).toBe('seccion')
    expect(slotId('2026-12-04', { at: '13:10', kind: 'seccion' })).toBe('2026-12-04-seccion-1310')
    expect(slotId('2026-12-04', { at: '07:10', kind: 'matutina' })).toBe('2026-12-04-matutina')
    expect(isCorteId('2026-12-04-seccion-1810')).toBe(true)
  })

  it('takes the busiest section with enough stories from enough newsrooms', () => {
    const picked = pickSection(
      edition([
        section('Noticias', ['Reforma', 'El País', 'BBC', 'Reuters', 'NYT']),
        section('Tecnología', ['The Verge', 'Wired', 'Ars Technica', 'Xataka']),
        section('Cultura', ['Letras Libres', 'Letras Libres', 'Letras Libres', 'Letras Libres']),
      ]),
      [],
      NOW,
    )
    expect(picked?.category).toBe('Noticias')
  })

  it('skips sections without three newsrooms, catch-alls, and boards', () => {
    expect(
      pickSection(
        edition([
          section('Cultura', ['Letras Libres', 'Letras Libres', 'Nexos', 'Nexos']),
          section('Otros', ['A', 'B', 'C', 'D']),
          { category: 'Foros', stories: ['a', 'b', 'c', 'd'].map(() => story('Foros', 'Reddit', { sources: ['reddit.com'] })) },
        ]),
        [],
        NOW,
      ),
    ).toBeNull()
  })

  it('rests a section for three days, and favours the lighter ones on a weekend', () => {
    const today = edition([
      section('Noticias', ['Reforma', 'El País', 'BBC', 'Reuters', 'NYT']),
      section('Cultura', ['Letras Libres', 'Nexos', 'El País', 'Gatopardo']),
    ])
    const told = { at: '2026-12-02 13:10', kind: 'seccion', section: 'Noticias' } as Corte
    expect(pickSection(today, [told], NOW)?.category).toBe('Cultura')
    expect(pickSection(today, [{ ...told, at: '2026-11-30 13:10' }], NOW)?.category).toBe('Noticias')
    expect(pickSection(today, [], SATURDAY)?.category).toBe('Cultura')
  })
})

describe('a section corte', () => {
  const corte = compose({ at: '2026-12-04 13:10', base: BASE, createdAt: NOW, items, kind: 'seccion', section: 'Tecnología', writtenBy: 'model' })

  it('is named for its section and written for each network', () => {
    expect(corte.id).toBe('2026-12-04-seccion-1310')
    expect(corteName(corte)).toBe('Lo mejor de Tecnología')
    expect(corte.texts.x).toMatch(/^Lo mejor de Tecnología, viernes 4 de diciembre\./)
    expect(corte.texts.x).toContain('utm_campaign=secciones')
    expect(corte.texts.instagram).toContain('#tecnologia')
    expect(corte.texts.instagram).toContain('Desliza')
  })

  it('goes to Instagram as a carousel: cover, one slide per story, the way to the section', () => {
    const [post] = feedPosts([settle(corte, corte.deadline + 1)], BASE, NOW + 60_000)
    const images = (post.channels as { instagram?: { images: Array<{ alt: string; url: string }> } }).instagram?.images || []
    expect(images.map((image) => image.url)).toEqual([0, 1, 2, 3, 4].map((i) => `${BASE}/cortes/${corte.id}/carrusel/${i}.jpg`))
    expect(images[1].alt).toContain('Publicado por Reforma y El País')
  })
})

describe('a slot that does not go out', () => {
  it('says so, with the hour and why', async () => {
    const { skippedMessage } = await import('@/lib/cortes/telegram')
    expect(skippedMessage('Lo mejor de la sección', '18:10', 'ninguna sección tuvo hoy 4 historias.')).toBe(
      '⏭️ Panfleto · Lo mejor de la sección de las 18:10 no sale hoy: ninguna sección tuvo hoy 4 historias.',
    )
  })
})
