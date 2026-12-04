import { loadEdition, type EditionResult } from '@/lib/personalized/edition'
import { readerEditionSource } from '@/lib/personalized/load'
import { fetchReaderArticle, identifyReader } from '@/lib/personalized/reader'
import { getUsableSessionSecret } from '@/lib/personalized/resolver'
import { fingerprintKey } from '@/lib/personalized/session'
import { getEditionStore } from '@/lib/personalized/store'

// The house edition (Panfleto consolidation P4): the same newspaper the reader gets from their own sources,
// built from the redacción's validated sources (the champion327 account, read with HOUSE_MINIFLUX_KEY).
// It is what every signed-out visitor's Portada shows, and the default layer a new reader follows.

// The cookie that hides the Edición Panfleto band on a reader's own Portada ('0' = hidden).
export { HOUSE_LAYER_COOKIE_NAME as HOUSE_LAYER_COOKIE } from './cookie'

export const getHouseKey = () => process.env.HOUSE_MINIFLUX_KEY?.trim() || null

let houseUserId: number | null = null

const resolveHouseUserId = async (key: string) => {
  if (houseUserId) return houseUserId
  const identity = await identifyReader(key)
  if (identity.kind !== 'ok') throw new Error(`house key: ${identity.kind}`)
  houseUserId = identity.userId
  return houseUserId
}

export const loadHouseEdition = async (now = Date.now()): Promise<EditionResult | null> => {
  const key = getHouseKey()
  if (!key) return null
  const userId = await resolveHouseUserId(key)

  // Same store, freshness rules and incremental refresh as a reader's edition, under the house account's id.
  return loadEdition({
    now,
    reader: { keyFingerprint: fingerprintKey(key, getUsableSessionSecret() || 'house'), userId },
    source: readerEditionSource(key),
    store: getEditionStore(),
  })
}

// One entry of the house account, for the public reader view. Miniflux scopes entries to the key's user,
// so an id outside the house account answers 404, never another reader's entry.
export const fetchHouseArticle = (entryId: number) => {
  const key = getHouseKey()
  if (!key) throw new Error('HOUSE_MINIFLUX_KEY is not set')
  return fetchReaderArticle(key, entryId)
}

// The house account signs in like anyone (its username is its owner's login, so it isn't renamed); wherever
// the site names the signed-in reader, the house account is shown as the redacción.
export const HOUSE_DISPLAY_NAME = 'la redacción'

export const readerDisplayName = async (reader: { userId: number; username: string }) => {
  const key = getHouseKey()
  if (!key) return reader.username
  try {
    return (await resolveHouseUserId(key)) === reader.userId ? HOUSE_DISPLAY_NAME : reader.username
  } catch {
    return reader.username
  }
}
