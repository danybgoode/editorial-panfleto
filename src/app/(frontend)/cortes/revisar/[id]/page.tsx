import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { NAMES, stamp } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { validReviewKey } from '@/lib/cortes/telegram'

import { decide } from './actions'

// Where the owner says yes. Reached only from the Telegram button; the key is good for this one corte.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { referrer: 'no-referrer', robots: { follow: false, index: false }, title: 'Revisar' }

const NOTES: Record<string, string> = {
  largo: 'No cabe: X acepta 280 caracteres y Threads 500. Tus cambios no se guardaron.',
  no: 'Se queda en casa.',
  si: 'Publicado en el sitio. Sale en redes a su hora, o en unos 10 minutos si ya pasó.',
  tarde: 'Se pasó la hora de este corte.',
  ya: 'Este corte ya estaba decidido.',
}

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ llave?: string; nota?: string }> }

// Read outside the component: it looks at the clock.
const load = async (id: string) => {
  const corte = await corteStore().get(id)
  return corte && { corte, open: corte.status === 'draft' && Date.now() <= corte.deadline }
}

export default async function ReviewPage({ params, searchParams }: PageProps) {
  const [{ id }, { llave, nota }] = await Promise.all([params, searchParams])
  if (!validReviewKey(id, llave)) notFound()
  const loaded = await load(id)
  if (!loaded) notFound()
  const { corte, open } = loaded
  const state = { approved: 'Publicado.', draft: open ? '' : NOTES.tarde, rejected: 'No se publicó.' }[corte.status]

  return (
    <div className="ep-container corte corte-review">
      <header className="front-context">
        <p>{corte.at}</p>
        <h1>{NAMES[corte.kind]}</h1>
        <p>{(nota && NOTES[nota]) || state || `Tienes hasta las ${stamp(corte.deadline).slice(11)}.`}</p>
      </header>
      {corte.warnings.map((warning) => (
        <p className="corte-review__warning" key={warning}>
          {warning}
        </p>
      ))}
      <form action={decide}>
        <input name="id" type="hidden" value={id} />
        <input name="llave" type="hidden" value={llave} />
        {corte.items.map((item, i) => (
          <label key={item.sourceUrl}>
            <span>
              {item.outlets.map((o) => o.name).join(', ')} ·{' '}
              <a href={item.sourceUrl} rel="noopener noreferrer" target="_blank">
                ver la nota
              </a>
            </span>
            <textarea defaultValue={item.title} name={`titulo-${i}`} readOnly={!open} rows={2} />
          </label>
        ))}
        {open && (
          <div className="corte-review__buttons">
            <button name="que" type="submit" value="publicar">
              Publicar
            </button>
            <button name="que" type="submit" value="no">
              No publicar
            </button>
          </div>
        )}
        <details open={nota === 'largo'}>
          <summary>Los textos de redes</summary>
          <p>Si cambias un titular arriba, los textos que no toques se rehacen solos. Un titular vacío se quita.</p>
          <label>
            <span>X</span>
            <textarea defaultValue={corte.texts.x} name="x" readOnly={!open} rows={9} />
          </label>
          <label>
            <span>Threads</span>
            <textarea defaultValue={corte.texts.threads} name="threads" readOnly={!open} rows={9} />
          </label>
          {corte.texts.instagram && (
            <>
              <label>
                <span>Instagram</span>
                <textarea defaultValue={corte.texts.instagram} name="instagram" readOnly={!open} rows={12} />
              </label>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="Imagen para Instagram" height={1350} src={`/cortes/${id}/instagram.jpg?llave=${llave}`} width={1080} />
            </>
          )}
        </details>
        {corte.status === 'approved' && (
          <div className="corte-review__buttons">
            <button name="que" type="submit" value="no">
              Retirarlo del sitio
            </button>
          </div>
        )}
      </form>
    </div>
  )
}
