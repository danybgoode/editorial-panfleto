import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import ffmpegPath from 'ffmpeg-static'
import sharp from 'sharp'

import { REEL } from './layers'
import type { Layer, Reel } from './templates'

// A reel as Instagram wants it: 1080×1920, H.264 + AAC (a silent track), 30 fps, moov atom first. Kept small
// (≈2–3 MB) because the site serves it through a function, whose responses stop at 4.5 MB.
//
// Memory: ffmpeg decodes every looped layer for every frame, so each layer is trimmed to its content first (a
// headline is ~900×400, not 1080×1920) and ffmpeg runs on two threads. Full-frame layers peaked at 1.6 GB and
// the function was killed; trimmed ones stay in the low hundreds of MB.
const FPS = 30
const FADE = 0.45

const hex = (value: string) => value.replace(/^#/, '0x')

// The filter graph: a drifting gradient with a little grain, then each layer faded (and risen) in at its time.
export const filterGraph = (reel: Reel) => {
  const steps = [`[0:v]noise=alls=${reel.background.grain}:allf=t[bg0]`]
  reel.layers.forEach((item: Layer, index) => {
    const input = index + 2
    const end = item.end ?? reel.duration
    const fades = [
      `fade=in:st=${item.start}:d=${FADE}:alpha=1`,
      ...(item.end !== undefined ? [`fade=out:st=${(end - FADE).toFixed(2)}:d=${FADE}:alpha=1`] : []),
    ]
    steps.push(`[${input}:v]format=rgba,${fades.join(',')}[l${index}]`)
    const rise = item.rise || 0
    const top = item.top || 0
    const y = rise
      ? `'${top}+if(lt(t,${item.start}),${rise},if(lt(t,${item.start + 0.6}),${rise}*(1-(t-${item.start})/0.6),0))'`
      : String(top)
    steps.push(
      `[bg${index}][l${index}]overlay=x=${item.left || 0}:y=${y}:eval=frame:enable='between(t,${item.start},${end})'[bg${index + 1}]`,
    )
  })
  steps.push(`[bg${reel.layers.length}]format=yuv420p[v]`)
  return steps.join(';')
}

export const ffmpegArgs = (reel: Reel, layerFiles: string[], out: string) => {
  const { colors, speed } = reel.background
  const gradient = [
    `gradients=s=${REEL.width}x${REEL.height}`,
    ...colors.slice(0, 8).map((color, i) => `c${i}=${hex(color)}`),
    `n=${Math.min(colors.length, 8)}`,
    `speed=${speed}`,
    `r=${FPS}`,
    `d=${reel.duration}`,
    'seed=7',
  ].join(':')
  return [
    '-hide_banner', '-loglevel', 'error', '-y', '-filter_threads', '1', '-threads', '2',
    '-f', 'lavfi', '-i', gradient,
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
    ...layerFiles.flatMap((file) => ['-loop', '1', '-framerate', String(FPS), '-t', String(reel.duration), '-i', file]),
    '-filter_complex', filterGraph(reel),
    '-map', '[v]', '-map', '1:a',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-maxrate', '2600k', '-bufsize', '5200k',
    '-x264-params', 'rc-lookahead=10:threads=2',
    '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '64k',
    '-t', String(reel.duration), '-movflags', '+faststart',
    out,
  ]
}

const run = (args: string[]) =>
  new Promise<void>((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error('ffmpeg-static has no binary for this platform'))
    const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let errors = ''
    child.stderr.on('data', (chunk) => (errors = (errors + String(chunk)).slice(-2000)))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${errors}`))))
  })

// A layer without its transparent margin, and where it goes. Even sizes and offsets keep chroma aligned.
export const trimLayer = async (item: Layer): Promise<Layer> => {
  const { data, info } = await sharp(item.png).trim({ threshold: 0 }).png().toBuffer({ resolveWithObject: true })
  const left = Math.max(0, -(info.trimOffsetLeft ?? 0))
  const top = Math.max(0, -(info.trimOffsetTop ?? 0))
  return { ...item, left: left - (left % 2), png: data, top: top - (top % 2) }
}

export const renderReel = async (reel: Reel): Promise<Buffer> => {
  const dir = await mkdtemp(path.join(tmpdir(), 'reel-'))
  try {
    const trimmed = { ...reel, layers: await Promise.all(reel.layers.map(trimLayer)) }
    const files = await Promise.all(
      trimmed.layers.map(async (item, index) => {
        const file = path.join(dir, `layer-${index}.png`)
        await writeFile(file, item.png)
        return file
      }),
    )
    const out = path.join(dir, 'reel.mp4')
    await run(ffmpegArgs(trimmed, files, out))
    return await readFile(out)
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
}
