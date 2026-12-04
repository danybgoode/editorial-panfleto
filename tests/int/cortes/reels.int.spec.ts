import { describe, expect, it } from 'vitest'

import { applyEdits, compose, feedPosts, reelHash, settle, type CorteItem } from '@/lib/cortes/plan'
import { nextReel } from '@/lib/reels/pipeline'
import { ffmpegArgs, filterGraph } from '@/lib/reels/render'
import { templateFor, type Reel } from '@/lib/reels/templates'

const BASE = 'https://panfleto.com.mx'
const NOW = Date.UTC(2026, 11, 4, 20, 50)
const item = (title: string, names = ['Reforma', 'El País', 'BBC']): CorteItem => ({
  entryId: 1, outlets: names.map((name, i) => ({ feedId: i, name })), sourceName: names[0], sourceUrl: 'https://x.example', title,
})
const alcance = compose({ at: '2026-12-04 14:50', base: BASE, createdAt: NOW, items: [item('Noruega cambia al comité del Nobel')], kind: 'alcance', writtenBy: 'model' })
const sobremesa = compose({ at: '2026-12-04 15:10', base: BASE, createdAt: NOW, items: [item('Uno'), item('Dos sobre otra cosa'), item('Tres más')], kind: 'sobremesa', writtenBy: 'model' })
const tarde = compose({ at: '2026-12-04 18:10', base: BASE, createdAt: NOW, items: [item('Uno'), item('Dos sobre otra cosa'), item('Tres más')], kind: 'seccion', section: 'Cultura', writtenBy: 'model' })

describe('which corte gets a reel', () => {
  it('Alcance, the morning and night editions, and the evening section', () => {
    expect(templateFor(alcance)).toBe('ultima-hora')
    expect(templateFor({ at: '2026-12-04 07:10', kind: 'matutina' })).toBe('edicion')
    expect(templateFor({ at: '2026-12-04 21:10', kind: 'cierre' })).toBe('edicion')
    expect(templateFor(tarde)).toBe('seccion')
    expect(templateFor({ at: '2026-12-04 13:10', kind: 'seccion' })).toBeNull()
    expect(templateFor(sobremesa)).toBeNull()
  })

  it('renders the next one due, never a blocked or an old one, and again after an edit', () => {
    expect(nextReel([sobremesa, { ...alcance, status: 'rejected' }], NOW)).toBeUndefined()
    expect(nextReel([alcance], NOW + 25 * 3_600_000)).toBeUndefined()
    expect(nextReel([sobremesa, alcance], NOW)?.id).toBe(alcance.id)
    const done = { ...alcance, reel: { hash: reelHash(alcance), key: 'k', template: 'ultima-hora' } }
    expect(nextReel([done], NOW)).toBeUndefined()
    const edited = applyEdits(done, BASE, { texts: {}, titles: ['Noruega renueva al comité del Nobel de la Paz'] })
    expect(nextReel([edited], NOW)?.id).toBe(alcance.id)
  })
})

describe('what Instagram gets', () => {
  const approved = <T extends typeof alcance>(corte: T) => settle(corte, corte.deadline + 1)
  const instagram = (corte: typeof alcance) => feedPosts([approved(corte)], BASE, NOW + 60_000)[0].channels.instagram

  it('an Alcance goes to Instagram only once its reel is ready, as a reel', () => {
    expect(instagram(alcance)).toBeUndefined()
    const ready = { ...alcance, reel: { hash: reelHash(alcance), key: 'k', template: 'ultima-hora' } }
    expect(instagram(ready)).toMatchObject({ video: { url: `${BASE}/cortes/${alcance.id}/reel.mp4?v=${reelHash(alcance)}` } })
    expect(instagram(ready)?.text).toContain('Ya lo publican')
  })

  it('a section falls back to its carousel, the sobremesa keeps its card', () => {
    expect(instagram(tarde)?.images).toHaveLength(5)
    expect(instagram(sobremesa)?.images?.[0].url).toContain('/instagram.jpg')
  })
})

describe('the ffmpeg recipe', () => {
  const reel: Reel = {
    background: { colors: ['#0d0c0b', '#7b1e2b'], grain: 5, speed: 0.01 }, coverMs: 1000, duration: 8,
    layers: [{ png: Buffer.from(''), rise: 40, start: 0.6 }, { end: 4, png: Buffer.from(''), start: 1 }],
    template: 'ultima-hora',
  }

  it('chains every layer over the background with its own fade and time', () => {
    const graph = filterGraph(reel)
    expect(graph).toContain('[2:v]format=rgba,fade=in:st=0.6')
    expect(graph).toContain("[bg0][l0]overlay=x=0:y='0+if(lt(t,0.6),40")
    expect(graph).toContain('fade=out:st=3.55')
    expect(graph.endsWith('[bg2]format=yuv420p[v]')).toBe(true)
  })

  it('makes an Instagram-shaped file', () => {
    const args = ffmpegArgs(reel, ['a.png', 'b.png'], 'out.mp4').join(' ')
    expect(args).toContain('gradients=s=1080x1920:c0=0x0d0c0b:c1=0x7b1e2b:n=2')
    expect(args).toContain('-c:v libx264')
    expect(args).toContain('-movflags +faststart')
    expect(args).toContain('anullsrc')
  })
})
