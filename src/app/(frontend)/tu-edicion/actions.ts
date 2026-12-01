'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import { ReaderTokenRejected, rebuildEdition } from '@/lib/personalized/edition'
import { readerEditionSource } from '@/lib/personalized/load'
import { isPersonalizedEditionEnabled, resolvePersonalizedReader } from '@/lib/personalized/resolver'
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
