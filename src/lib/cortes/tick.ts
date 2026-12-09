import { getHouseKey, loadHouseEdition } from '@/lib/house/edition'
import { getServerSideURL } from '@/utilities/getURL'

import {
  ALCANCE_MAX_PER_DAY, candidates, compose, corteName, dueSlot, hasBannedWord, inAlcanceHours, LEAD_MS, localStamp, pickAlcance,
  pickHeadlines, pickSection, SLOTS, slotId, stamp, toItem, toldBy, type Corte,
} from './plan'
import { addWantedSources, WANTED_FLAG } from './sources'
import { corteStore } from './store'
import { askForYes, canAsk, DIGEST_AT, sendDigest } from './telegram'
import { isNews } from './headline'
import { writeHeadlines } from './write'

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
  const messageId = await askForYes(corte)
  // Read again: the owner may have answered from the message in the moment it took to send.
  if (messageId) {
    const fresh = await store.get(corte.id)
    await store.put({ ...(fresh || corte), telegram: { messageId } })
  }
  return corte.id
}

// A section slot missed (feeder down, a deploy, nothing worth posting at the time) is drafted late, up to this long
// after its hour, for a time far enough ahead that the owner can still block it.
const CATCH_UP_MS = 3 * 3_600_000

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

export const tick = async (now: number): Promise<string> => {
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
  const { day, time } = localStamp(now)
  // Enough history to know which sections had their turn in the last few days.
  const recent = await store.recent(40)

  // The night's summary, once a day: what went out, what was blocked, what never made it and why.
  if (time >= DIGEST_AT && !(await store.flag(`digest:${day}`))) {
    await store.setFlag(`digest:${day}`, 2 * 86_400)
    const today = recent.filter((c) => c.id.startsWith(day)).sort((a, b) => a.at.localeCompare(b.at))
    const skips = await store.skips(day)
    if (today.length || skips.length) await sendDigest(day, today, skips).catch(() => undefined)
    return 'digest sent'
  }
  const told = toldBy(recent.filter((c) => now - c.createdAt < 20 * 3_600_000))
  const due = dueSlot(now)
  const missed = SLOTS.find(
    (s) =>
      s.kind === 'seccion' &&
      minutesOf(time) > minutesOf(s.at) &&
      (minutesOf(time) - minutesOf(s.at)) * 60_000 <= CATCH_UP_MS &&
      !recent.some((c) => c.id === slotId(day, s)),
  )
  const slot = due && !recent.some((c) => c.id === slotId(day, due)) ? due : missed
  const late = slot === missed && slot !== undefined

  if (slot) {
    // A slot that can't be filled is retried on each visit until its hour; on the last one (under 12 minutes
    // left) why is noted, once, for the night's summary.
    const left = minutesOf(slot.at) - minutesOf(time)
    const skip = async (reason: string, outcome: string) => {
      const flag = `skipped:${slotId(day, slot)}`
      if ((late || left <= 12) && !(await store.flag(flag))) {
        await store.setFlag(flag, 2 * 86_400)
        await store.addSkip(day, { at: slot.at, name: corteName({ kind: slot.kind }), reason }).catch(() => undefined)
      }
      return outcome
    }
    if (late && (await store.flag(`skipped:${slotId(day, slot)}`))) return 'missed slot already reported'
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
    // The engine chooses (deterministic, plan.ts); a model, if one answers, only rewrites the chosen headlines.
    const chosen = pickHeadlines(pool, slot.kind, slot.items)
    if (chosen.length < slot.min) {
      return skip(
        `solo hay ${chosen.length} de ${slot.min} historias que valgan${section ? ` en ${section.category}` : ''}.`,
        `only ${chosen.length} stories for ${slot.kind}`,
      )
    }
    const written = await writeHeadlines(chosen)
    return draft(
      compose({
        at: late ? stamp(now + LEAD_MS) : `${day} ${slot.at}`, base, createdAt: now, idAt: `${day} ${slot.at}`,
        items: written.items, kind: slot.kind, section: section?.category,
        warnings: [...(late ? [`Va tarde: tocaba a las ${slot.at}.`] : []), ...written.warnings],
        writtenBy: written.provider ? 'model' : 'headlines',
      }),
      store,
    )
  }

  if (!inAlcanceHours(now)) return 'quiet hours'
  if (recent.filter((c) => c.kind === 'alcance' && c.at.startsWith(day)).length >= ALCANCE_MAX_PER_DAY) return 'enough for today'
  const edition = await freshEdition(now)
  const story = edition && pickAlcance(edition, told, now)
  if (!story) return 'no news'
  if (hasBannedWord(story.title) || !isNews(story.title)) return 'not a headline to post'
  const written = await writeHeadlines([toItem(story)])
  return draft(
    compose({
      at: stamp(now), base, createdAt: now, items: written.items, kind: 'alcance',
      warnings: written.warnings, writtenBy: written.provider ? 'model' : 'headlines',
    }),
    store,
  )
}
