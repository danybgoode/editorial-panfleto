import Link from 'next/link'
import React from 'react'

export default function NotFound() {
  return (
    <section className="empty-state ep-container">
      <h1>Esta página no existe.</h1>
      <p>
        Puede que la hayamos movido o que el enlace venga incompleto. Las noticias de hoy están en la{' '}
        <Link href="/">portada</Link>; todo, en orden, en el <Link href="/lector">Lector</Link>.
      </p>
    </section>
  )
}
