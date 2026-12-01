import type { Metadata } from 'next'
import React from 'react'

// The browser sheet's last screen. iOS doesn't let a page close its own sheet, so it says how.
export default async function AppSignInDonePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  return (
    <div className="ep-container">
      <section className="front-context app-handoff">
        <p>Entrar en la app</p>
        {error ? (
          <>
            <h1>No pudimos confirmar.</h1>
            <p>Cierra esta ventana y vuelve a tocar «Entrar» en la app.</p>
          </>
        ) : (
          <>
            <h1>Listo.</h1>
            <p>
              Toca <strong>OK</strong> o <strong>Listo</strong> arriba para cerrar esta ventana: la app ya entró
              con tu cuenta.
            </p>
          </>
        )}
      </section>
    </div>
  )
}

export const metadata: Metadata = { robots: { follow: false, index: false }, title: 'Listo' }
