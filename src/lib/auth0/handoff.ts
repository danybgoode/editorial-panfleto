import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

import type { EditionStore } from '@/lib/personalized/store'

// Signing in from the installed app (iOS home-screen PWA).
//
// iOS gives a standalone web app its own cookie jar. Auth0 (and Google behind it) live on other origins, so
// iOS opens them in an in-app browser sheet with a DIFFERENT jar: the sign-in succeeds there and the session
// cookie lands in the sheet, never in the app. So the app hands the sign-in off and collects the result:
//
//   1. app   POST /auth/app/start      → a handoff: an id + a claim secret (httpOnly cookie in the APP's jar)
//                                         and a short code the app shows.
//   2. sheet /entrar?app=<id> … Auth0 … /auth/callback → the session is parked on the handoff, NOT released;
//                                         the sheet gets a confirm token (cookie in the SHEET's jar).
//   3. sheet /auth/app/confirmar       → "does your app show K7Q2?" → POST /auth/app/aprobar (needs the
//                                         sheet's confirm token) → released.
//   4. app   POST /auth/app/reclamar   → needs the app's claim secret → session cookies set in the app.
//
// Step 3 is what stops a crafted link: an attacker can start a handoff and send its sign-in link, but the
// victim's sheet would show a code the victim's app never displayed, and the attacker can't approve without the
// victim's sheet cookie. Everything expires in 10 minutes and is single use.

export const HANDOFF_TTL_SECONDS = 10 * 60
export const HANDOFF_COOKIE = 'panfleto_app_handoff' // app jar: "<id>.<claim secret>"
export const CONFIRM_COOKIE = 'panfleto_app_confirm' // sheet jar: "<id>.<confirm token>"

// No 0/O, 1/I/L: it's read off one screen and compared with another.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export type HandoffStatus = 'pending' | 'signed' | 'ready'

export type HandoffRecord = {
  claimHash: string
  code: string
  confirmHash?: string
  returnTo: string
  session?: { created: boolean; sealed: string }
  status: HandoffStatus
}

const hash = (value: string) => createHash('sha256').update(value).digest('base64url')

const equalHashes = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const env = () => process.env.VERCEL_ENV || 'development'
const recordKey = (id: string) => `panfleto:app-handoff:${env()}:${hash(id)}`
const txKey = (state: string) => `panfleto:auth-tx:${env()}:${hash(state)}`

export const isHandoffId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(value)

export const newCode = (bytes = randomBytes(4)) =>
  Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('')

// "<id>.<secret>" cookie values, parsed strictly.
export const splitPair = (value: string | undefined): [string, string] | null => {
  if (!value) return null
  const [id, secret, extra] = value.split('.')
  return isHandoffId(id) && secret && secret.length >= 32 && extra === undefined ? [id, secret] : null
}

const read = async (store: EditionStore, id: string): Promise<HandoffRecord | null> => {
  const raw = await store.get(recordKey(id)).catch(() => null)
  if (!raw) return null
  try {
    return JSON.parse(raw) as HandoffRecord
  } catch {
    return null
  }
}

const write = (store: EditionStore, id: string, record: HandoffRecord) =>
  store.set(recordKey(id), JSON.stringify(record), HANDOFF_TTL_SECONDS)

export const startHandoff = async (store: EditionStore, returnTo: string) => {
  const id = randomBytes(24).toString('base64url')
  const secret = randomBytes(32).toString('base64url')
  const code = newCode()
  await write(store, id, { claimHash: hash(secret), code, returnTo, status: 'pending' })
  return { code, cookie: `${id}.${secret}`, id }
}

export const readHandoff = read

// Step 2: park the session (sealed exactly as the session cookie would be) until the sheet confirms.
export const parkSession = async (
  store: EditionStore,
  id: string,
  session: { created: boolean; sealed: string },
): Promise<null | string> => {
  const record = await read(store, id)
  if (!record || record.status !== 'pending') return null
  const confirm = randomBytes(32).toString('base64url')
  await write(store, id, { ...record, confirmHash: hash(confirm), session, status: 'signed' })
  return `${id}.${confirm}`
}

// Step 3: only the sheet that signed in holds the confirm token.
export const approveHandoff = async (store: EditionStore, confirmCookie: string | undefined) => {
  const pair = splitPair(confirmCookie)
  if (!pair) return false
  const [id, confirm] = pair
  const record = await read(store, id)
  if (!record || record.status !== 'signed' || !record.confirmHash) return false
  if (!equalHashes(hash(confirm), record.confirmHash)) return false
  await write(store, id, { ...record, status: 'ready' })
  return true
}

export type ClaimOutcome =
  | { kind: 'expired' }
  | { kind: 'ready'; returnTo: string; session: { created: boolean; sealed: string } }
  | { kind: 'waiting'; status: HandoffStatus }

// Step 4: only the app that started the handoff holds the claim secret. Single use.
export const claimHandoff = async (store: EditionStore, claimCookie: string | undefined): Promise<ClaimOutcome> => {
  const pair = splitPair(claimCookie)
  if (!pair) return { kind: 'expired' }
  const [id, secret] = pair
  const record = await read(store, id)
  if (!record || !equalHashes(hash(secret), record.claimHash)) return { kind: 'expired' }
  if (record.status !== 'ready' || !record.session) return { kind: 'waiting', status: record.status }
  await store.del(recordKey(id)).catch(() => undefined)
  return { kind: 'ready', returnTo: record.returnTo, session: record.session }
}

// The sign-in transaction, kept server-side for handoffs: the sheet that finishes the sign-in may not hold the
// cookie the app's /entrar set (iOS can move the whole navigation, or only the Auth0 leg, into the sheet).
export const storeTransaction = (store: EditionStore, state: string, sealed: string) =>
  store.set(txKey(state), sealed, HANDOFF_TTL_SECONDS)

export const takeTransaction = async (store: EditionStore, state: string) => {
  const sealed = await store.get(txKey(state)).catch(() => null)
  if (sealed) await store.del(txKey(state)).catch(() => undefined)
  return sealed
}
