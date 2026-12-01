import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { Button } from '@/components/ui/button'
import {
  isPersonalizedEditionEnabled,
  resolvePersonalizedReader,
} from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'
import { readerDisplayName } from '@/lib/house/edition'

export const dynamic = 'force-dynamic'

// The sign-in page (Panfleto consolidation P2). One account opens panfleto.com.mx and the reader at
// app.panfleto.com.mx; signing in here goes through the same Auth0 as the reader's own "Entrar con Auth0".
// Every place that needs a reader still redirects here, with ?error= when something went wrong.

const errors: Record<string, string> = {
  auth: 'No pudimos confirmar tu inicio de sesión. Inténtalo de nuevo.',
  caido:
    'panfleto no está respondiendo ahora mismo. Tu cuenta está bien: inténtalo de nuevo en unos minutos.',
  cancelado: 'Cancelaste el inicio de sesión. Cuando quieras, aquí sigue.',
  config: 'El inicio de sesión no está disponible en este momento.',
  token: 'Tu sesión se cerró (la llave se revocó en tu lector). Entra de nuevo y la renovamos.',
  vencido: 'El inicio de sesión tardó demasiado. Empieza de nuevo.',
  verifica:
    'Ya existe una cuenta de panfleto con ese correo. Confirma tu correo (te enviamos un enlace) y vuelve a entrar para unirlas.',
  vinculada:
    'Ese correo ya está unido a otra forma de entrar. Usa la que elegiste antes (por ejemplo, Google).',
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; volver?: string }>
}) {
  if (!isPersonalizedEditionEnabled()) notFound()

  const { error, volver } = await searchParams
  const reader = resolvePersonalizedReader((await cookies()).get(SESSION_COOKIE)?.value)
  const message = error ? errors[error] : undefined
  const displayName = reader ? await readerDisplayName(reader) : null
  const next = encodeURIComponent(volver || '/tu-edicion')

  return (
    <div className="ep-container">
      <section className="front-context">
        <p>Tu edición</p>
        <h1>Tus fuentes, como un periódico.</h1>
        <p>
          Con tu cuenta, esta portada se arma con los medios que tú sigues: arriba lo que publicaron
          varios de ellos, no lo último que llegó. La misma cuenta abre tu lector.
        </p>
      </section>

      {reader ? (
        <section className="empty-state">
          <p>
            Ya entraste como <strong>{displayName}</strong>.{' '}
            <Link href="/tu-edicion">Ir a tu edición</Link>
          </p>
        </section>
      ) : (
        <section className="empty-state grid max-w-xl gap-5">
          {message && (
            <p className="text-base" role="alert">
              {message}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <a href={`/unete?volver=${next}`}>Crear mi edición</a>
            </Button>
            <Button asChild variant="outline">
              <a href={`/entrar?volver=${next}`}>Ya tengo cuenta</a>
            </Button>
          </div>

          <p className="text-sm">
            Entra con Google o con tu correo. Si ya usas panfleto, es la misma cuenta: tus fuentes te
            esperan. Las cuentas nuevas empiezan con las fuentes que recomienda la redacción, y puedes
            cambiarlas cuando quieras.
          </p>
        </section>
      )}
    </div>
  )
}

export const metadata: Metadata = {
  robots: { follow: false, index: false },
  title: 'Entra a tu edición',
}
