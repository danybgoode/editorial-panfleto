import { reelHash, reelReady, type Corte } from '@/lib/cortes/plan'
import type { corteStore } from '@/lib/cortes/store'

import { ffmpegArgs, OUTPUT_FILE, trimLayer } from './render'
import { putReel, reelKey, reelStorageReady } from './storage'
import { buildReel, templateFor, type TemplateName } from './templates'

const DAY_MS = 24 * 60 * 60 * 1000
// What the VM may send back: a reel is ≈2–3 MB, and a function takes no request body over 4.5 MB.
export const MAX_REEL_BYTES = 4 * 1024 * 1024

// The corte whose reel should be made next: a draft or an approved corte from the last day that has a template and
// no reel for its current text (a headline the owner edited makes the old reel stale).
export const nextReel = (cortes: Corte[], now: number) =>
  cortes.find(
    (corte) => corte.status !== 'rejected' && now - corte.createdAt < DAY_MS && templateFor(corte) !== null && !reelReady(corte),
  )

// What the VM's reel job (deploy/oci/reels) needs to make one reel: the layers, drawn here because they use the site's
// fonts and design, and the exact ffmpeg arguments, written here so the recipe has one home (render.ts). The VM writes
// the layers under these names, runs ffmpeg in an empty folder and sends OUTPUT_FILE back to saveReel.
//
// 6 Dec 2026: reels were rendered inside the function feeder's visit to /cortes/feed.json woke, ≈30–60 CPU-seconds
// each, enough on their own to spend Vercel's free Active CPU; on the VM they cost under 0.5% of its day.
export type ReelJob = {
  args: string[]
  corteId: string
  hash: string
  layers: Array<{ name: string; png: string }>
  output: string
  template: TemplateName
}

export const nextReelJob = async (cortes: Corte[], now: number): Promise<ReelJob | null> => {
  const corte = nextReel(cortes, now)
  if (!corte) return null
  const reel = await buildReel(corte)
  if (!reel) return null
  const trimmed = { ...reel, layers: await Promise.all(reel.layers.map(trimLayer)) }
  const names = trimmed.layers.map((_, index) => `layer-${index}.png`)
  return {
    args: ffmpegArgs(trimmed, names, OUTPUT_FILE),
    corteId: corte.id,
    hash: reelHash(corte),
    layers: trimmed.layers.map((layer, index) => ({ name: names[index], png: Buffer.from(layer.png).toString('base64') })),
    output: OUTPUT_FILE,
    template: reel.template,
  }
}

export type SaveOutcome = 'gone' | 'no storage' | 'saved' | 'stale'

// A reel the VM made. The corte is read again before saving, so a decision or an edit taken while it rendered wins:
// a reel for text that has since changed is dropped and the next job makes the new one.
export const saveReel = async (
  store: ReturnType<typeof corteStore>,
  { bytes, corteId, hash }: { bytes: Uint8Array; corteId: string; hash: string },
): Promise<SaveOutcome> => {
  if (!reelStorageReady()) return 'no storage'
  const corte = await store.get(corteId)
  if (!corte) return 'gone'
  const template = templateFor(corte)
  if (!template || reelHash(corte) !== hash) return 'stale'
  const key = reelKey(corte.id, hash)
  await putReel(key, Buffer.from(bytes))
  const fresh = await store.get(corte.id)
  if (!fresh || reelHash(fresh) !== hash) return 'stale'
  await store.put({ ...fresh, reel: { hash, key, template } })
  return 'saved'
}
