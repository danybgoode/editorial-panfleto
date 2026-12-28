import { NextResponse, type NextRequest } from 'next/server'

import { loadEdition, ReaderTokenRejected, ReaderUnavailable } from '@/lib/personalized/edition'
import { readerEditionSource } from '@/lib/personalized/load'
import { buildPrintEdition, PRINT_DEFAULT, PRINT_MAX } from '@/lib/personalized/print'
import { fetchReaderArticle, identifyReader, isUnauthorizedError } from '@/lib/personalized/reader'
import { getUsableSessionSecret, isPersonalizedEditionEnabled } from '@/lib/personalized/resolver'
import { fingerprintKey } from '@/lib/personalized/session'
import { getEditionStore } from '@/lib/personalized/store'
import { loadReads, mostRead } from '@/lib/reads'

export const dynamic = 'force-dynamic'
export const maxDuration = 90

const answer = (body: unknown, status = 200) =>
  NextResponse.json(body, { headers: { 'Cache-Control': 'private, no-store' }, status })

// The reader's edition with its texts, for a device without a browser session (the Kindle plugin). It proves who
// it is with the reader's own Miniflux key, sent in the header Miniflux itself uses; the key is never stored.
export async function GET(request: NextRequest) {
  const secret = getUsableSessionSecret()
  if (!isPersonalizedEditionEnabled() || !secret) return answer({ error: 'not-found' }, 404)

  const token = request.headers.get('x-auth-token') || ''
  const identity = await identifyReader(token)
  if (identity.kind === 'unavailable') return answer({ error: 'unavailable' }, 502)
  if (identity.kind !== 'ok') return answer({ error: 'rejected' }, 401)

  const asked = Number(request.nextUrl.searchParams.get('max') || PRINT_DEFAULT)
  const max = Number.isInteger(asked) && asked > 0 ? Math.min(asked, PRINT_MAX) : PRINT_DEFAULT

  const load = () =>
    loadEdition({
      now: Date.now(),
      reader: { keyFingerprint: fingerprintKey(token, secret), userId: identity.userId },
      source: { ...readerEditionSource(token), identify: async () => identity },
      store: getEditionStore({ fallback: true }),
    })

  try {
    let loaded = await load()
    // A page can show the stored edition and refresh behind it; paper can't, so it waits for today's.
    if (loaded.refresh) {
      await loaded.refresh()
      loaded = await load()
    }
    const print = await buildPrintEdition({
      builtAt: loaded.builtAt,
      edition: loaded.edition,
      fetchArticle: (id, options) => fetchReaderArticle(token, id, options),
      max,
      read: mostRead(loaded.edition, await loadReads()),
    })
    return answer(print)
  } catch (error) {
    if (error instanceof ReaderTokenRejected || isUnauthorizedError(error)) return answer({ error: 'rejected' }, 401)
    if (!(error instanceof ReaderUnavailable))
      console.error('[tu-edicion] could not print an edition', { message: String(error) })
    return answer({ error: 'unavailable' }, 502)
  }
}
