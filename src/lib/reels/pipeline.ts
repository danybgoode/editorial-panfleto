import { reelHash, reelReady, type Corte } from '@/lib/cortes/plan'
import type { corteStore } from '@/lib/cortes/store'

import { renderReel } from './render'
import { putReel, reelKey, reelStorageReady } from './storage'
import { buildReel, templateFor } from './templates'

const DAY_MS = 24 * 60 * 60 * 1000

// The corte whose reel should be made next: a draft or an approved corte from the last day that has a template and
// no reel for its current text (a headline the owner edited makes the old reel stale).
export const nextReel = (cortes: Corte[], now: number) =>
  cortes.find(
    (corte) => corte.status !== 'rejected' && now - corte.createdAt < DAY_MS && templateFor(corte) !== null && !reelReady(corte),
  )

// One reel per call: feeder's visit every ten minutes is the clock, as it is for the writer. The corte is read again
// before saving, so a decision taken while the reel rendered is never undone.
export const renderNextReel = async (store: ReturnType<typeof corteStore>, cortes: Corte[], now: number) => {
  if (!reelStorageReady()) return 'no storage'
  const corte = nextReel(cortes, now)
  if (!corte) return 'nothing to render'
  const reel = await buildReel(corte)
  if (!reel) return 'no template'
  const hash = reelHash(corte)
  const key = reelKey(corte.id, hash)
  await putReel(key, await renderReel(reel))
  const fresh = await store.get(corte.id)
  if (!fresh || reelHash(fresh) !== hash) return `stale ${corte.id}`
  await store.put({ ...fresh, reel: { hash, key, template: reel.template } })
  return `reel ${corte.id} (${reel.template})`
}
