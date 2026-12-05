import { createHmac, timingSafeEqual } from 'node:crypto'

import { getServerSideURL } from '@/utilities/getURL'

import { corteName, stamp, type Corte } from './plan'

// The owner's veto. The draft goes to the reports bot (oracle-edge/notify/README.md) with a button to a private page;
// the key in that link is an HMAC of the corte's id, good for that corte only.
const credentials = () => {
  const token = process.env.TELEGRAM_REPORTS_BOT_TOKEN?.trim()
  const chat = process.env.TELEGRAM_REPORTS_CHAT_ID?.trim()
  return token && chat ? { chat, token } : null
}
export const canAsk = () => Boolean(credentials() && process.env.PAYLOAD_SECRET)

export const reviewKey = (id: string, secret = process.env.PAYLOAD_SECRET) =>
  secret ? createHmac('sha256', secret).update(`corte:${id}`).digest('hex').slice(0, 40) : ''

export const validReviewKey = (id: string, given: unknown, secret = process.env.PAYLOAD_SECRET) => {
  const expected = reviewKey(id, secret)
  if (!expected || typeof given !== 'string' || given.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected))
}

export const reviewMessage = (corte: Corte) =>
  [
    `📰 Panfleto · ${corteName(corte)} de las ${corte.at.slice(11)}`,
    corte.items
      .map((item) => `• ${item.title}\n  ${item.outlets.map((o) => o.name).join(', ')}`)
      .join('\n'),
    ...(corte.warnings.length ? [`⚠️ ${corte.warnings.join('\n⚠️ ')}`] : []),
    `Sale solo si no lo bloqueas antes de las ${stamp(corte.deadline).slice(11)}.`,
  ].join('\n\n').slice(0, 4000)

const send = async (body: Record<string, unknown>) => {
  const to = credentials()
  if (!to) return null
  return fetch(`https://api.telegram.org/bot${to.token}/sendMessage`, {
    body: JSON.stringify({ chat_id: to.chat, disable_web_page_preview: true, ...body }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
}

const networks = (corte: Corte) => ['X', 'Threads', ...(corte.texts.instagram ? ['Instagram'] : [])]

type Said = { auto?: boolean; wasApproved?: boolean }

// Said back once it is decided, by the owner or by the clock, so the chat reads as a record. The links to the posts
// follow from feeder once Buffer publishes them. feeder never takes back what Buffer already has.
export const decisionMessage = (corte: Corte, now: number, { auto, wasApproved }: Said = {}) => {
  const page = `${getServerSideURL()}/cortes/${corte.id}`
  if (corte.status !== 'approved') {
    return [
      `↩️ Panfleto · ${corteName(corte)} bloqueado, no se publica.\n${corte.items[0].title}`,
      ...(wasApproved ? ['Si ya está en la cola de Buffer, bórralo allá.'] : []),
    ].join('\n\n')
  }
  const at = stamp(Date.parse(`${corte.at.replace(' ', 'T')}:00-06:00`))
  const when = Date.parse(`${corte.at.replace(' ', 'T')}:00-06:00`) > now + 10 * 60_000 ? `a las ${at.slice(11)}` : 'en unos 10 minutos'
  return [
    auto ? `✅ Panfleto · ${corteName(corte)} sale solo: nadie lo bloqueó` : `✅ Panfleto · ${corteName(corte)} aprobado`,
    corte.items.map((item) => `• ${item.title}`).join('\n'),
    `En el sitio ya: ${page}`,
    `Sale en ${networks(corte).join(', ')} ${when}. Te mando los links cuando salga.`,
  ].join('\n\n')
}

export const tellDecision = async (corte: Corte, said: Said = {}) => {
  const response = await send({ text: decisionMessage(corte, Date.now(), said) })
  if (response && !response.ok) console.error('[cortes] telegram did not take the confirmation', { id: corte.id })
}

export const askForYes = async (corte: Corte) => {
  const to = credentials()
  if (!to) return false
  const response = await fetch(`https://api.telegram.org/bot${to.token}/sendMessage`, {
    body: JSON.stringify({
      chat_id: to.chat,
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [[{ text: 'Revisar o bloquear', url: `${getServerSideURL()}/cortes/revisar/${corte.id}?llave=${reviewKey(corte.id)}` }]],
      },
      text: reviewMessage(corte),
    }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!response?.ok) console.error('[cortes] telegram did not take the draft', { id: corte.id, status: response?.status })
  return Boolean(response?.ok)
}

// A slot that won't go out, said once so the owner isn't left waiting for a draft that isn't coming.
export const skippedMessage = (name: string, at: string, reason: string) => `⏭️ Panfleto · ${name} de las ${at} no sale hoy: ${reason}`
export const tellSkipped = (name: string, at: string, reason: string) => send({ text: skippedMessage(name, at, reason) })
