import { getHouseKey, loadHouseEdition } from '@/lib/house/edition'
import { getServerSideURL } from '@/utilities/getURL'

import {
  ALCANCE_MAX_PER_DAY, candidates, compose, corteName, dueSlot, hasBannedWord, inAlcanceHours, localStamp, looksSpanish, pickAlcance,
  pickHeadlines, pickSection, slotId, stamp, toItem, type Corte,
} from './plan'
import { addWantedSources, WANTED_FLAG } from './sources'
import { corteStore } from './store'
import { askForYes, canAsk, tellSkipped } from './telegram'
import { writeWithModel } from './write'

// One look at the clock and the news. feeder reads /cortes/feed.json every ten minutes and that is what calls this,
// after the answer is sent: no cron of our own to forget. Safe to call as often as anyone likes: one at a time, at
// most every four minutes, and a corte that exists is never written again.
const GAP_SECONDS = 4 * 60

const freshEdition = async (now: number) => {
  const loaded = await loadHouseEdition(now)
  if (!loaded?.refresh) return loaded?.edition
  await loaded.refresh()
  return (await loadHouseEdition(now))?.edition
}

const draft = async (corte: Corte, store: ReturnType<typeof corteStore>) => {
  // Stored first: if Telegram fails, the next look must not write (and pay for) it again.
  await store.add(corte)
  await askForYes(corte)
  return corte.id
}

export const tick = async (now: number, gatewayToken?: string): Promise<string> => {
  const key = getHouseKey()
  if (!key) return 'no house key'
  const store = corteStore()
  // The lock is left to expire: it is also the minimum gap between looks.
  if (!(await store.lock(GAP_SECONDS))) return 'too soon'

  if (!(await store.flag(WANTED_FLAG))) {
    try {
      await addWantedSources(key)
      await store.setFlag(WANTED_FLAG)
    } catch (error) {
      console.error('[cortes] could not add the new sources', { message: String(error) })
    }
  }
  if (!canAsk()) return 'nobody to ask'

  const base = getServerSideURL()
  const { day } = localStamp(now)
  // Enough history to know which sections had their turn in the last few days.
  const recent = await store.recent(40)
  const told = recent.filter((c) => now - c.createdAt < 20 * 3_600_000).flatMap((c) => c.items.map((i) => i.title))
  const slot = dueSlot(now)

  if (slot && !recent.some((c) => c.id === slotId(day, slot))) {
    // A slot that can't be filled is retried on each visit until its hour; on the last one (under 12 minutes
    // left) the owner is told why, once, instead of waiting for a draft that won't come.
    const { time } = localStamp(now)
    const left = Number(slot.at.slice(0, 2)) * 60 + Number(slot.at.slice(3)) - (Number(time.slice(0, 2)) * 60 + Number(time.slice(3)))
    const skip = async (reason: string, outcome: string) => {
      const flag = `skipped:${slotId(day, slot)}`
      if (left <= 12 && !(await store.flag(flag))) {
        await store.setFlag(flag, 2 * 86_400)
        await tellSkipped(corteName({ kind: slot.kind }), slot.at, reason).catch(() => undefined)
      }
      return outcome
    }
    const edition = await freshEdition(now)
    if (!edition) return 'no edition'
    // A section post reads only its section; it is skipped, not forced, when no section has enough today.
    const section = slot.kind === 'seccion' ? pickSection(edition, recent, now) : null
    if (slot.kind === 'seccion' && !section) {
      return skip('ninguna sección tuvo hoy 4 historias de 3 medios distintos (o les toca descansar).', 'no section today')
    }
    const scoped = section ? { ...edition, corroborated: [], front: [], sections: [section] } : edition
    // The night edition closes the day: its first story may well be one the other two already told.
    const pool = candidates(scoped, slot.kind === 'cierre' ? [] : told)
    const written = await writeWithModel({ count: slot.items, kind: slot.kind, pool, token: gatewayToken })
    const model = written && written.items.length >= slot.min ? written : null
    const items = model ? model.items : pickHeadlines(pool, slot.kind, slot.items)
    if (items.length < slot.min) {
      const why = written
        ? `el modelo eligió solo ${written.items.length} de ${slot.min} historias.`
        : `el modelo no respondió (AI Gateway sin crédito o sin acceso) y solo hay ${items.length} titulares en español de ${slot.min} necesarios${section ? ` en ${section.category}` : ''}.`
      return skip(why, `only ${items.length} stories for ${slot.kind}`)
    }
    return draft(
      compose({
        at: `${day} ${slot.at}`, base, createdAt: now, items, kind: slot.kind, section: section?.category,
        warnings: model?.warnings, writtenBy: model ? 'model' : 'headlines',
      }),
      store,
    )
  }

  if (!inAlcanceHours(now)) return 'quiet hours'
  if (recent.filter((c) => c.kind === 'alcance' && c.at.startsWith(day)).length >= ALCANCE_MAX_PER_DAY) return 'enough for today'
  const edition = await freshEdition(now)
  const story = edition && pickAlcance(edition, told, now)
  if (!story) return 'no news'
  const written = await writeWithModel({ count: 1, kind: 'alcance', pool: [story], token: gatewayToken })
  const item = written?.items[0] || (looksSpanish(story.title) && !hasBannedWord(story.title) ? toItem(story) : null)
  if (!item) return 'no spanish headline'
  return draft(
    compose({
      at: stamp(now), base, createdAt: now, items: [item], kind: 'alcance',
      warnings: written?.warnings, writtenBy: written?.items[0] ? 'model' : 'headlines',
    }),
    store,
  )
}
