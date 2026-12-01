import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import React from 'react'

import { Button } from '@/components/ui/button'
import { CONFIRM_COOKIE, readHandoff, splitPair } from '@/lib/auth0/handoff'
import { getEditionStore } from '@/lib/personalized/store'

export const dynamic = 'force-dynamic'

// The browser sheet, after signing in for the installed app: confirm the code the app is showing.
export default async function ConfirmAppSignInPage() {
  const pair = splitPair((await cookies()).get(CONFIRM_COOKIE)?.value)
  const record = pair ? await readHandoff(getEditionStore(), pair[0]) : null
  const valid = record?.status === 'signed'

  return (
    <div className="ep-container">
      <section className="front-context app-handoff">
        <p>Entrar en la app</p>
        {valid ? (
          <>
            <h1>¿Tu app de Panfleto muestra este código?</h1>
            <p className="app-handoff__code" aria-label={record.code.split('').join(' ')}>
              {record.code}
            </p>
            <form action="/auth/app/aprobar" method="post">
              <Button type="submit">Sí, entrar en la app</Button>
            </form>
            <p className="text-sm">
              Si no abriste Panfleto en tu teléfono hace un momento, o el código no coincide, cierra esta
              ventana: nadie entra a tu cuenta sin este paso.
            </p>
          </>
        ) : (
          <>
            <h1>Este inicio de sesión ya venció.</h1>
            <p>Cierra esta ventana y vuelve a tocar «Entrar» en la app.</p>
          </>
        )}
      </section>
    </div>
  )
}

export const metadata: Metadata = { robots: { follow: false, index: false }, title: 'Entrar en la app' }
