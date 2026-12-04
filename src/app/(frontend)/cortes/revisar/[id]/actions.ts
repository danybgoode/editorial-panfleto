'use server'

import { redirect } from 'next/navigation'

import { applyEdits, X_LIMIT, xLength } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { tellDecision, validReviewKey } from '@/lib/cortes/telegram'
import { getServerSideURL } from '@/utilities/getURL'

export async function decide(form: FormData) {
  const id = String(form.get('id') || '')
  const key = String(form.get('llave') || '')
  if (!validReviewKey(id, key)) redirect('/')
  const store = corteStore()
  const corte = await store.get(id)
  if (!corte) redirect('/')
  const back = (note: string) => `/cortes/revisar/${id}?llave=${key}&nota=${note}`
  const now = Date.now()

  if (form.get('que') !== 'publicar') {
    // The block, and also the way back after a yes: the page and the feed drop it. What Buffer already took is
    // deleted there, by hand.
    const rejected = { ...corte, decidedAt: now, status: 'rejected' as const }
    await store.put(rejected)
    await tellDecision(rejected, { wasApproved: corte.status === 'approved' })
    redirect(back('no'))
  }
  if (corte.status !== 'draft') redirect(back('ya'))
  if (now > corte.deadline) redirect(back('tarde'))

  const field = (name: string) => (form.has(name) ? String(form.get(name)) : undefined)
  const edited = applyEdits(corte, getServerSideURL(), {
    texts: { instagram: field('instagram'), threads: field('threads'), x: field('x') },
    titles: corte.items.map((_, i) => String(form.get(`titulo-${i}`) ?? '')),
  })
  if (xLength(edited.texts.x) > X_LIMIT || [...edited.texts.threads].length > 500) redirect(back('largo'))
  const approved = { ...edited, decidedAt: now, status: 'approved' as const }
  await store.put(approved)
  await tellDecision(approved)
  redirect(back('si'))
}
