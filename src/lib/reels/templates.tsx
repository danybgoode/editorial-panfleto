import React from 'react'

import { corteName, listNames, longDate, type Corte } from '@/lib/cortes/plan'

import { clamp, footer, headlineSize, layer, SAFE, TOKENS } from './layers'

// The reel template library. Each template turns a corte into a background (an ffmpeg gradient that drifts) and
// timed text layers. Add a template here and to `templateFor`; the renderer and the pipeline don't change.

export type Background = { colors: string[]; grain: number; speed: number }
export type Layer = {
  png: Buffer
  // Where the trimmed layer sits in the frame (render.ts trims the transparent margin off every layer).
  left?: number
  top?: number
  // Seconds. A layer without `end` stays to the last frame.
  start: number
  end?: number
  // Pixels it rises while fading in (0: just fades).
  rise?: number
}
export type Reel = { background: Background; coverMs: number; duration: number; layers: Layer[]; template: TemplateName }
export type TemplateName = 'edicion' | 'seccion' | 'ultima-hora'

const outletsLine = (corte: Corte, index = 0) => listNames(corte.items[index].outlets.map((o) => o.name))

// R1 · Última hora: an Alcance. Dark ink mesh with the accent, the headline rising line by line, then who runs it.
async function ultimaHora(corte: Corte): Promise<Reel> {
  const [item] = corte.items
  const title = clamp(item.title, 120)
  return {
    background: { colors: ['0x0d0c0b', '0x5a0f18', '0xa1262f', '0x17263a'], grain: 7, speed: 0.012 },
    coverMs: 2600,
    duration: 8,
    layers: [
      {
        png: await layer(
          <div style={{ display: 'flex' }}>
            <div style={{ background: TOKENS.paper, color: TOKENS.alert, display: 'flex', fontSize: 34, letterSpacing: 6, padding: '12px 18px' }}>
              ÚLTIMA HORA
            </div>
          </div>,
          { top: SAFE.top + 40 },
        ),
        start: 0.1,
      },
      {
        png: await layer(
          <div style={{ color: TOKENS.paper, display: 'flex', fontSize: headlineSize(title), lineHeight: 1.1 }}>{title}</div>,
          { top: SAFE.top + 220 },
        ),
        rise: 60,
        start: 0.6,
      },
      {
        png: await layer(
          <div style={{ color: TOKENS.paper, display: 'flex', flexDirection: 'column' }}>
            <div style={{ color: TOKENS.rose, display: 'flex', fontSize: 30, letterSpacing: 4 }}>
              {`COINCIDEN ${item.outlets.length} MEDIOS`}
            </div>
            <div style={{ display: 'flex', fontSize: 42, lineHeight: 1.25, marginTop: 12 }}>{clamp(outletsLine(corte), 90)}</div>
          </div>,
          { top: SAFE.bottom - 330 },
        ),
        rise: 30,
        start: 1.9,
      },
      { png: await footer(TOKENS.paper, 'rgba(251,250,247,0.45)', 'panfleto.com.mx'), start: 0 },
    ],
    template: 'ultima-hora',
  }
}

// R2 · Edición: La matutina or El cierre. Paper with a slow warm light; one big numbered story per beat.
const BEAT = 3.2
async function edicion(corte: Corte): Promise<Reel> {
  const intro = 1.6
  const outro = 2.2
  const items = corte.items.slice(0, 5)
  const duration = intro + items.length * BEAT + outro
  const stories: Layer[] = await Promise.all(
    items.map(async (item, index) => ({
      end: intro + (index + 1) * BEAT,
      png: await layer(
        <div style={{ color: TOKENS.ink, display: 'flex', flexDirection: 'column' }}>
          <div style={{ color: TOKENS.accent, display: 'flex', fontSize: 200, lineHeight: 1 }}>{String(index + 1)}</div>
          <div style={{ display: 'flex', fontSize: headlineSize(item.title) - 6, lineHeight: 1.12, marginTop: 20 }}>
            {clamp(item.title, 120)}
          </div>
          <div style={{ color: TOKENS.muted, display: 'flex', fontSize: 34, letterSpacing: 2, marginTop: 30 }}>
            {clamp(listNames(item.outlets.map((o) => o.name)).toUpperCase(), 60)}
          </div>
        </div>,
        { top: SAFE.top + 260 },
      ),
      rise: 40,
      start: intro + index * BEAT,
    })),
  )
  return {
    background: { colors: ['0xfbfaf7', '0xf3e2c4', '0xfbfaf7', '0xefe6da'], grain: 3, speed: 0.008 },
    coverMs: Math.round((intro + 0.8) * 1000),
    duration,
    layers: [
      {
        png: await layer(
          <div style={{ color: TOKENS.ink, display: 'flex', flexDirection: 'column' }}>
            <div style={{ color: TOKENS.accent, display: 'flex', fontSize: 32, letterSpacing: 5 }}>
              {longDate(corte.at.slice(0, 10)).toUpperCase()}
            </div>
            <div style={{ display: 'flex', fontSize: 88, lineHeight: 1, marginTop: 10 }}>{corteName(corte)}</div>
          </div>,
          { top: SAFE.top },
        ),
        start: 0,
      },
      ...stories,
      {
        png: await layer(
          <div style={{ color: TOKENS.ink, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 84, lineHeight: 1.05 }}>Quién lo publicó y dónde leerlo</div>
            <div style={{ color: TOKENS.accent, display: 'flex', fontSize: 44, marginTop: 30 }}>Link en el perfil</div>
          </div>,
          { top: SAFE.top + 380 },
        ),
        rise: 30,
        start: duration - outro,
      },
      { png: await footer(TOKENS.ink, TOKENS.ink, 'panfleto.com.mx'), start: 0 },
    ],
    template: 'edicion',
  }
}

// R3 · Sección del día: navy, the section's name, three paper cards stacking in.
async function seccion(corte: Corte): Promise<Reel> {
  const items = corte.items.slice(0, 3)
  const cards: Layer[] = await Promise.all(
    items.map(async (item, index) => ({
      png: await layer(
        <div style={{ background: TOKENS.paper, color: TOKENS.ink, display: 'flex', flexDirection: 'column', padding: '26px 30px' }}>
          <div style={{ display: 'flex', fontSize: item.title.length > 70 ? 40 : 46, lineHeight: 1.15 }}>{clamp(item.title, 110)}</div>
          <div style={{ color: TOKENS.accent, display: 'flex', fontSize: 26, letterSpacing: 2, marginTop: 14 }}>
            {clamp(listNames(item.outlets.map((o) => o.name)).toUpperCase(), 50)}
          </div>
        </div>,
        { top: SAFE.top + 300 + index * 330 },
      ),
      rise: 50,
      start: 0.7 + index * 0.6,
    })),
  )
  return {
    background: { colors: ['0x17263a', '0x24406a', '0x0f1a29', '0x1d3049'], grain: 4, speed: 0.01 },
    coverMs: 3200,
    duration: 9,
    layers: [
      {
        png: await layer(
          <div style={{ color: TOKENS.paper, display: 'flex', flexDirection: 'column' }}>
            <div style={{ color: TOKENS.navyLight, display: 'flex', fontSize: 34, letterSpacing: 6 }}>LO MEJOR DE</div>
            <div style={{ display: 'flex', fontSize: (corte.section || '').length > 10 ? 108 : 132, lineHeight: 1 }}>
              {corte.section || 'la sección'}
            </div>
          </div>,
          { top: SAFE.top },
        ),
        rise: 30,
        start: 0.1,
      },
      ...cards,
      { png: await footer(TOKENS.paper, 'rgba(251,250,247,0.45)', longDate(corte.at.slice(0, 10))), start: 0 },
    ],
    template: 'seccion',
  }
}

// Which corte gets which reel. The sobremesa keeps its list card and the 13:10 section its carousel.
export const templateFor = (corte: Pick<Corte, 'at' | 'kind'>): TemplateName | null => {
  if (corte.kind === 'alcance') return 'ultima-hora'
  if (corte.kind === 'matutina' || corte.kind === 'cierre') return 'edicion'
  if (corte.kind === 'seccion' && corte.at.slice(11) >= '17:00') return 'seccion'
  return null
}

export const buildReel = (corte: Corte): Promise<Reel> | null => {
  const template = templateFor(corte)
  if (template === 'ultima-hora') return ultimaHora(corte)
  if (template === 'edicion') return edicion(corte)
  if (template === 'seccion') return seccion(corte)
  return null
}
