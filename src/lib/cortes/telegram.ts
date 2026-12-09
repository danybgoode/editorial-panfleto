import { createHmac, timingSafeEqual } from 'node:crypto'

import { getServerSideURL } from '@/utilities/getURL'

import { corteName, stamp, type Corte, type Kind } from './plan'

// The owner's veto, through the reports bot (oracle-edge/notify/README.md). Each corte is ONE message that changes
// as it goes: the draft with a button to a private page, then the decision, then (written by feeder) the links once
// Buffer publishes. Only the three editions buzz; the rest arrive silently, and the slots that don't go out wait for
// the night's summary (agreed 9 Dec 2026: about 27 messages a day was noise).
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

// The editions buzz; an Alcance or a section post lands without a sound and can still be blocked from the chat.
export const QUIET: ReadonlySet<Kind> = new Set(['alcance', 'seccion'])
export const isQuiet = (corte: Pick<Corte, 'kind'>) => QUIET.has(corte.kind)

const reviewButton = (corte: Corte) => ({
  inline_keyboard: [[{ text: 'Revisar o bloquear', url: `${getServerSideURL()}/cortes/revisar/${corte.id}?llave=${reviewKey(corte.id)}` }]],
})

// One Bot API call. Resolves to Telegram's `result`, or null when it is not configured or did not take it.
const call = async (method: string, body: Record<string, unknown>) => {
  const to = credentials()
  if (!to) return null
  const response = await fetch(`https://api.telegram.org/bot${to.token}/${method}`, {
    body: JSON.stringify({ chat_id: to.chat, disable_web_page_preview: true, ...body }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!response) return null
  const answer = (await response.json().catch(() => null)) as { description?: string; ok?: boolean; result?: unknown } | null
  // Saying the same thing twice is not a failure.
  if (!response.ok && answer?.description?.includes('message is not modified')) return true
  if (!response.ok || !answer?.ok) {
    console.error('[cortes] telegram refused', { method, status: response.status, why: answer?.description })
    return null
  }
  return answer.result ?? true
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

// The draft. Resolves to the message's id, kept on the corte so every later word edits this same message.
export const askForYes = async (corte: Corte): Promise<number | null> => {
  const sent = (await call('sendMessage', {
    disable_notification: isQuiet(corte),
    reply_markup: reviewButton(corte),
    text: reviewMessage(corte),
  })) as { message_id?: number } | null
  if (!sent) console.error('[cortes] telegram did not take the draft', { id: corte.id })
  return typeof sent?.message_id === 'number' ? sent.message_id : null
}

const networks = (corte: Corte) => ['X', 'Threads', ...(corte.texts.instagram ? ['Instagram'] : [])]
const titles = (corte: Corte) => corte.items.map((item) => `• ${item.title}`).join('\n')
const pageOf = (corte: Corte) => `${getServerSideURL()}/cortes/${corte.id}`

type Said = { auto?: boolean; wasApproved?: boolean }

// What the draft's message becomes once it is decided, by the owner or by the clock.
export const decisionMessage = (corte: Corte, now: number, { auto, wasApproved }: Said = {}) => {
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
    titles(corte),
    `En el sitio ya: ${pageOf(corte)}`,
    `Sale en ${networks(corte).join(', ')} ${when}. Los links aparecen aquí cuando salga.`,
  ].join('\n\n')
}

// The message is edited, never a new one: an edit makes no sound. If there is no message to edit (the draft never
// reached Telegram) or Telegram won't edit it, the decision goes as a new message: one that buzzes like its draft
// would have, since the owner may not have seen it at all. The other thing that buzzes: a block after a yes, which
// needs the owner's hand in Buffer.
export const tellDecision = async (corte: Corte, said: Said = {}) => {
  const text = decisionMessage(corte, Date.now(), said)
  const messageId = corte.telegram?.messageId
  const edited =
    messageId &&
    (await call('editMessageText', {
      message_id: messageId,
      text,
      ...(corte.status === 'approved' ? { reply_markup: reviewButton(corte) } : {}),
    }))
  if (edited) {
    if (said.wasApproved) await call('sendMessage', { reply_to_message_id: messageId, text: `↩️ ${corteName(corte)}: bórralo de la cola de Buffer si ya está ahí.` })
    return
  }
  await call('sendMessage', { disable_notification: Boolean(messageId) || (isQuiet(corte) && !said.wasApproved), text })
}

// --- the night's summary -----------------------------------------------------------------------------------------

// A slot that won't go out is no longer said on the spot: it waits here.
export type Skip = { at: string; name: string; reason: string }
export const skippedMessage = (name: string, at: string, reason: string) => `⏭️ Panfleto · ${name} de las ${at} no sale hoy: ${reason}`

// After the last Alcance could have gone out.
export const DIGEST_AT = '22:45'

const MARK: Record<Corte['status'], string> = { approved: '✅', draft: '⏳', rejected: '↩️' }

export const digestMessage = (day: string, cortes: Corte[], skips: Skip[], base = getServerSideURL()) => {
  const out = cortes.filter((c) => c.status === 'approved').length
  const lines = [
    ...cortes.map((c) => ({ at: c.at.slice(11), text: `${MARK[c.status]} ${c.at.slice(11)} ${corteName(c)} · ${c.items[0]?.title ?? ''}` })),
    ...skips.map((s) => ({ at: s.at, text: `⏭️ ${s.at} ${s.name} · ${s.reason}` })),
  ]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((line) => line.text)
  return [
    `🗞️ Panfleto · el día ${day}`,
    `Salieron ${out} de ${cortes.length}${skips.length ? `; ${skips.length} no salieron` : ''}.`,
    lines.join('\n'),
    `Todo en ${base}/cortes`,
  ].join('\n\n').slice(0, 4000)
}

export const sendDigest = async (day: string, cortes: Corte[], skips: Skip[]) =>
  Boolean(await call('sendMessage', { text: digestMessage(day, cortes, skips) }))
