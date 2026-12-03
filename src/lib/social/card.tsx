import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { ImageResponse } from 'next/og'
import React from 'react'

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

export async function shareCard({ headline, kicker }: { headline: string; kicker: string }) {
  const font = await readFile(path.join(process.cwd(), 'src/assets/fonts/Gelasio-Bold.ttf'))
  const text = clampHeadline(headline)

  return new ImageResponse(
    (
      <div
        style={{
          background: '#fbfaf7',
          color: '#171513',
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
            borderBottom: '6px solid #171513',
            display: 'flex',
            justifyContent: 'space-between',
            paddingBottom: 18,
          }}
        >
          <div style={{ display: 'flex', fontSize: 52, letterSpacing: 1, lineHeight: 1 }}>PANFLETO</div>
          <div style={{ color: '#7b1e2b', display: 'flex', fontSize: 28, lineHeight: 1 }}>{clampHeadline(kicker, 40)}</div>
        </div>
        <div style={{ alignItems: 'center', display: 'flex', flexGrow: 1 }}>
          <div style={{ display: 'flex', fontSize: headlineSize(text.length), lineHeight: 1.12 }}>{text}</div>
        </div>
        <div style={{ color: '#6f6860', display: 'flex', fontSize: 26 }}>panfleto.com.mx</div>
      </div>
    ),
    { ...shareCardSize, fonts: [{ data: font, name: 'Gelasio', style: 'normal', weight: 700 }] },
  )
}
