import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { ImageResponse } from 'next/og'
import React from 'react'

import { TOKENS } from '@/lib/design/tokens'

import { seasonalMark } from './mark'

// The one share card: paper, a rule, a headline in the newspaper's serif. Gelasio has Georgia's metrics and an open licence
// (src/assets/fonts/OFL.txt); Georgia itself cannot be shipped.
export const shareCardSize = { height: 630, width: 1200 }

const MAX_HEADLINE = 150

export const clampHeadline = (value: string, max = MAX_HEADLINE) => {
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  return `${cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : undefined).replace(/[\s,;:.]+$/, '')}…`
}

export const headlineSize = (length: number) => (length <= 60 ? 80 : length <= 100 ? 66 : 54)

// PANFLETO, with the season's Panflo beside it when there is one.
export const Wordmark = ({ mark, size }: { mark: null | string; size: number }) => (
  <div style={{ alignItems: 'center', display: 'flex', fontSize: size, letterSpacing: 1, lineHeight: 1 }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {mark ? <img alt="" height={size + 14} src={mark} style={{ borderRadius: size, marginRight: 16 }} width={size + 14} /> : null}
    <div style={{ display: 'flex' }}>PANFLETO</div>
  </div>
)

export async function shareCard({ headline, kicker }: { headline: string; kicker: string }) {
  const font = await readFile(path.join(process.cwd(), 'src/assets/fonts/Gelasio-Bold.ttf'))
  const mark = await seasonalMark()
  const text = clampHeadline(headline)

  return new ImageResponse(
    (
      <div
        style={{
          background: TOKENS.paper,
          color: TOKENS.ink,
          display: 'flex',
          flexDirection: 'column',
          fontFamily: 'Gelasio',
          height: '100%',
          padding: '48px 64px',
          width: '100%',
        }}
      >
        <div
          style={{
            alignItems: 'flex-end',
            borderBottom: `6px solid ${TOKENS.ink}`,
            display: 'flex',
            justifyContent: 'space-between',
            paddingBottom: 18,
          }}
        >
          <Wordmark mark={mark} size={52} />
          <div style={{ color: TOKENS.accent, display: 'flex', fontSize: 28, lineHeight: 1 }}>{clampHeadline(kicker, 40)}</div>
        </div>
        <div style={{ alignItems: 'center', display: 'flex', flexGrow: 1 }}>
          <div style={{ display: 'flex', fontSize: headlineSize(text.length), lineHeight: 1.12 }}>{text}</div>
        </div>
        <div style={{ color: TOKENS.muted, display: 'flex', fontSize: 26 }}>panfleto.com.mx</div>
      </div>
    ),
    { ...shareCardSize, fonts: [{ data: font, name: 'Gelasio', style: 'normal', weight: 700 }] },
  )
}

// The 4:5 card for Instagram: the edition's stories and who published each.
export async function listCard({ date, items, kicker }: {
  date: string; items: Array<{ outlets: string; title: string }>; kicker: string
}) {
  const font = await readFile(path.join(process.cwd(), 'src/assets/fonts/Gelasio-Bold.ttf'))
  const mark = await seasonalMark()
  const longest = Math.max(...items.map((item) => item.title.length))
  const fontSize = items.length >= 5 ? (longest > 80 ? 42 : 48) : 56

  return new ImageResponse(
    (
      <div
        style={{
          background: TOKENS.paper, color: TOKENS.ink, display: 'flex', flexDirection: 'column', fontFamily: 'Gelasio', height: '100%',
          padding: '64px 72px', width: '100%',
        }}
      >
        <div style={{ alignItems: 'flex-end', borderBottom: `7px solid ${TOKENS.ink}`, display: 'flex', justifyContent: 'space-between', paddingBottom: 22 }}>
          <Wordmark mark={mark} size={50} />
          <div style={{ color: TOKENS.accent, display: 'flex', fontSize: 38, lineHeight: 1 }}>{kicker}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, justifyContent: 'space-around', padding: '24px 0' }}>
          {items.map((item) => (
            <div key={item.title} style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', fontSize, lineHeight: 1.15 }}>{clampHeadline(item.title, 110)}</div>
              <div style={{ color: TOKENS.accent, display: 'flex', fontSize: 27, marginTop: 8 }}>{clampHeadline(item.outlets, 64)}</div>
            </div>
          ))}
        </div>
        <div style={{ color: TOKENS.muted, display: 'flex', fontSize: 28, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex' }}>{date}</div>
          <div style={{ display: 'flex' }}>panfleto.com.mx</div>
        </div>
      </div>
    ),
    { fonts: [{ data: font, name: 'Gelasio', style: 'normal', weight: 700 }], height: 1350, width: 1080 },
  )
}

// --- the carousel: a section's best stories, one slide each, 4:5 ------------------------------------------------
// Colours are the site's tokens (paper, ink, accent, muted, rule); no publisher photos, ever.
const { accent: ACCENT, ink: INK, muted: MUTED, paper: PAPER, rose: ROSE } = TOKENS
export const slideSize = { height: 1350, width: 1080 }

const gelasio = async () => [
  { data: await readFile(path.join(process.cwd(), 'src/assets/fonts/Gelasio-Bold.ttf')), name: 'Gelasio', style: 'normal' as const, weight: 700 as const },
]

export type Slide =
  | { date: string; kind: 'cover'; section: string; total: number }
  | { index: number; kind: 'story'; outlets: string; section: string; title: string; total: number }
  | { kind: 'end'; section: string; url: string }

export async function slideCard(slide: Slide) {
  const fonts = await gelasio()
  const mark = await seasonalMark()
  // Satori lays out only real elements: three blocks (masthead, middle, foot) spread top to bottom.
  const frame = (background: string, color: string, rule: string, site: string, middle: React.ReactNode, foot: React.ReactNode) => (
    <div
      style={{
        background, color, display: 'flex', flexDirection: 'column', fontFamily: 'Gelasio', height: '100%',
        justifyContent: 'space-between', padding: '72px 80px', width: '100%',
      }}
    >
      <div style={{ alignItems: 'flex-end', borderBottom: `7px solid ${rule}`, display: 'flex', justifyContent: 'space-between', paddingBottom: 22 }}>
        <Wordmark mark={mark} size={50} />
        <div style={{ color: site, display: 'flex', fontSize: 30, lineHeight: 1 }}>panfleto.com.mx</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>{middle}</div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>{foot}</div>
    </div>
  )

  if (slide.kind === 'cover') {
    return new ImageResponse(
      frame(
        INK, PAPER, PAPER, ROSE,
        [
          <div key="k" style={{ color: ROSE, display: 'flex', fontSize: 44, letterSpacing: 4 }}>LO MEJOR DE</div>,
          <div key="s" style={{ display: 'flex', fontSize: slide.section.length > 10 ? 132 : 168, lineHeight: 1, marginTop: 12 }}>
            {slide.section}
          </div>,
          <div key="d" style={{ color: TOKENS.rule, display: 'flex', fontSize: 44, lineHeight: 1.2, marginTop: 36 }}>
            {`${slide.total} historias de hoy y quién las publicó`}
          </div>,
        ],
        [
          <div key="a" style={{ color: TOKENS.rule, display: 'flex', fontSize: 32 }}>{slide.date}</div>,
          <div key="b" style={{ color: TOKENS.rule, display: 'flex', fontSize: 32 }}>Desliza →</div>,
        ],
      ),
      { ...slideSize, fonts },
    )
  }
  if (slide.kind === 'story') {
    return new ImageResponse(
      frame(
        PAPER, INK, INK, MUTED,
        [
          <div key="n" style={{ color: ACCENT, display: 'flex', fontSize: 190, lineHeight: 1 }}>{String(slide.index)}</div>,
          <div key="t" style={{ display: 'flex', fontSize: slide.title.length > 90 ? 64 : 76, lineHeight: 1.1, marginTop: 24 }}>
            {clampHeadline(slide.title, 130)}
          </div>,
          <div key="o" style={{ color: ACCENT, display: 'flex', fontSize: 34, marginTop: 32 }}>
            {clampHeadline(`Publicado por ${slide.outlets}`, 70)}
          </div>,
        ],
        [
          <div key="a" style={{ color: MUTED, display: 'flex', fontSize: 30 }}>{`Lo mejor de ${slide.section}`}</div>,
          <div key="b" style={{ color: MUTED, display: 'flex', fontSize: 30 }}>{`${slide.index}/${slide.total}`}</div>,
        ],
      ),
      { ...slideSize, fonts },
    )
  }
  return new ImageResponse(
    frame(
      ACCENT, PAPER, PAPER, ROSE,
      [
        <div key="t" style={{ display: 'flex', fontSize: 96, lineHeight: 1.05 }}>{`Toda la sección ${slide.section}`}</div>,
        <div key="d" style={{ display: 'flex', fontSize: 44, lineHeight: 1.25, marginTop: 36 }}>
          Cada historia con su medio y el enlace al original.
        </div>,
      ],
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', fontSize: 40 }}>{slide.url}</div>
        <div style={{ color: TOKENS.rose, display: 'flex', fontSize: 32, marginTop: 10 }}>Link en el perfil</div>
      </div>,
    ),
    { ...slideSize, fonts },
  )
}
