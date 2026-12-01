// Hands a reader's chosen sources to fluxonline's /api/accounts/subscribe, which subscribes them in the
// background with the reader's own key. Used by the sign-up picker and by "add the suggested sources".

export type SourceChoice = { category: string; url: string }

export type SubscribeOutcome = 'accepted' | 'token' | 'unavailable'

export const subscribeChoices = async (token: string, feeds: SourceChoice[]): Promise<SubscribeOutcome> => {
  if (feeds.length === 0) return 'accepted'
  const endpoint = process.env.ACCOUNTS_URL?.trim().replace(/\/session$/, '/subscribe')
  const key = process.env.ACCOUNTS_CONNECTOR_KEY?.trim()
  if (!endpoint || !key) return 'unavailable'
  try {
    const res = await fetch(endpoint, {
      body: JSON.stringify({ feeds, token }),
      cache: 'no-store',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 401) return 'token'
    return res.ok ? 'accepted' : 'unavailable'
  } catch (error) {
    console.error('[fuentes] subscribe unreachable', { message: String(error) })
    return 'unavailable'
  }
}
