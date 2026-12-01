'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import { ReaderTokenRejected, rebuildEdition } from '@/lib/personalized/edition'
import { readerEditionSource } from '@/lib/personalized/load'
import { isPersonalizedEditionEnabled, resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { loadHouseCatalog } from '@/lib/house/catalog'
import { HOUSE_LAYER_COOKIE } from '@/lib/house/edition'
import { subscribeChoices } from '@/lib/house/subscribe'
import { markSeen } from '@/lib/house/suggestions'
import { SESSION_COOKIE } from '@/lib/personalized/session'
import { getEditionStore } from '@/lib/personalized/store'

export type RefreshEditionState = { status: 'idle' | 'updated' | 'unchanged' | 'busy' | 'error' }

export async function refreshReaderEdition(
  _previous: RefreshEditionState,
): Promise<RefreshEditionState> {
  if (!isPersonalizedEditionEnabled()) redirect('/')

  const cookieStore = await cookies()
  const reader = resolvePersonalizedReader(cookieStore.get(SESSION_COOKIE)?.value)
  if (!reader) redirect('/tu-edicion/conectar')

  try {
    const status = await rebuildEdition({
      now: Date.now(),
      source: readerEditionSource(reader.key),
      store: getEditionStore(),
      userId: reader.userId,
    })
    if (status !== 'busy') {
      revalidatePath('/tu-edicion')
      revalidatePath('/')
    }
    return { status }
  } catch (error) {
    if (error instanceof ReaderTokenRejected) redirect('/tu-edicion/salir')
    console.error('[tu-edicion] manual refresh failed', { message: String(error) })
    return { status: 'error' }
  }
}

// The Edición Panfleto layer on a reader's own Portada (Panfleto consolidation P4): on by default, one switch
// to hide or bring back. Remembered per browser.
export async function setHouseLayer(formData: FormData) {
  const show = formData.get('show') === '1'
  const cookieStore = await cookies()
  if (show) cookieStore.delete(HOUSE_LAYER_COOKIE)
  else
    cookieStore.set(HOUSE_LAYER_COOKIE, '0', {
      maxAge: 60 * 60 * 24 * 365,
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    })
  revalidatePath('/tu-edicion')
  redirect('/tu-edicion')
}

// "N fuentes nuevas en <sección>": add them (subscribed in the background) or not now. Either way they're
// marked seen, so the same sources aren't offered twice.
export async function answerSuggestion(formData: FormData) {
  const cookieStore = await cookies()
  const reader = resolvePersonalizedReader(cookieStore.get(SESSION_COOKIE)?.value)
  if (!reader) redirect('/tu-edicion/conectar')

  const ids = formData.getAll('feed').map((value) => Number(value)).filter(Number.isInteger)
  if (formData.get('add') === '1' && ids.length > 0) {
    const wanted = new Set(ids)
    const catalog = await loadHouseCatalog().catch(() => [])
    const choices = catalog.flatMap((category) =>
      category.feeds.filter((feed) => wanted.has(feed.id)).map((feed) => ({ category: category.title, url: feed.feedUrl })),
    )
    const outcome = await subscribeChoices(reader.key, choices)
    if (outcome === 'token') redirect('/tu-edicion/salir')
    if (outcome === 'unavailable') redirect('/tu-edicion?fuentes=error')
  }
  await markSeen(getEditionStore(), reader.userId, ids).catch(() => undefined)
  revalidatePath('/tu-edicion')
  redirect(formData.get('add') === '1' ? `/tu-edicion?fuentes=${ids.length}` : '/tu-edicion')
}
