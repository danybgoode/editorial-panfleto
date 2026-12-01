'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import { ReaderTokenRejected, rebuildEdition } from '@/lib/personalized/edition'
import { readerEditionSource } from '@/lib/personalized/load'
import { isPersonalizedEditionEnabled, resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { HOUSE_LAYER_COOKIE } from '@/lib/house/edition'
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
