import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { ImageResponse } from 'next/og'
import React from 'react'

import { clampHeadline, Wordmark } from '@/lib/social/card'
import { seasonalMark } from '@/lib/social/mark'

// The text of a reel, drawn as transparent 1080×1920 layers that ffmpeg lays over a moving background (render.ts).
// Everything sits inside Instagram's safe area: nothing above 240px or below 1600px.
export const REEL = { height: 1920, width: 1080 }
export const SAFE = { bottom: 1600, side: 90, top: 240 }

export { TOKENS } from '@/lib/design/tokens'

let font: Buffer | null = null
const gelasio = async () => {
  font ??= await readFile(path.join(process.cwd(), 'src/assets/fonts/Gelasio-Bold.ttf'))
  return [{ data: font, name: 'Gelasio', style: 'normal' as const, weight: 700 as const }]
}

// One layer: a full transparent frame with its content placed absolutely.
export const layer = async (children: React.ReactNode, style: React.CSSProperties) => {
  const image = new ImageResponse(
    (
      <div style={{ display: 'flex', fontFamily: 'Gelasio', height: '100%', position: 'relative', width: '100%' }}>
        <div style={{ display: 'flex', flexDirection: 'column', left: SAFE.side, position: 'absolute', right: SAFE.side, ...style }}>
          {children}
        </div>
      </div>
    ),
    { ...REEL, fonts: await gelasio() },
  )
  return Buffer.from(await image.arrayBuffer())
}

export const headlineSize = (text: string) => (text.length <= 50 ? 92 : text.length <= 80 ? 80 : 68)

export const footer = async (color: string, rule: string, right: string) => {
  const mark = await seasonalMark()
  return layer(
    <div
      style={{
        alignItems: 'center', borderTop: `4px solid ${rule}`, color, display: 'flex', justifyContent: 'space-between',
        paddingTop: 26,
      }}
    >
      <Wordmark mark={mark} size={56} />
      <div style={{ display: 'flex', fontSize: 30, opacity: 0.85 }}>{right}</div>
    </div>,
    { top: SAFE.bottom - 110 },
  )
}

export const clamp = clampHeadline
