'use client'

import React from 'react'

import type { Header as HeaderType, Section } from '@/payload-types'

import { CMSLink } from '@/components/Link'
import Link from 'next/link'
import { Menu, SearchIcon, X } from 'lucide-react'
import { getSectionHref } from '@/utilities/editorial'
import { ThemeSelector } from '@/providers/Theme/ThemeSelector'
import { ModeSwitch } from '@/components/Lector/ModeSwitch'

// The personalized edition's front door. Signed out, it opens the sign-in page; signed in, the edition.
// The header is static and cached for everyone, so "signed in" comes from a readable hint cookie set at
// sign-in (lib/auth0/cookies.ts); it grants nothing, every page with reader data opens the sealed session.
const EDITION_HREF = '/tu-edicion'
const SIGN_IN_HREF = '/tu-edicion/conectar'
const SIGNED_IN_HINT = 'panfleto_sesion=1'

const useSignedIn = () => {
  const [signedIn, setSignedIn] = React.useState(false)
  React.useEffect(() => {
    setSignedIn(document.cookie.split('; ').includes(SIGNED_IN_HINT))
  }, [])
  return signedIn
}
// Link to the reader (panfleto-reader)
const READER_HREF = 'https://app.panfleto.com.mx/feeds'
// The reader's own subscriptions; like the edition link, it sends a visitor without a session to connect.
const SOURCES_HREF = '/tu-edicion/fuentes'

export const HeaderNav: React.FC<{
  data: HeaderType
  sections: Section[]
  showEditionLink: boolean
}> = ({ data, sections, showEditionLink }) => {
  const [open, setOpen] = React.useState(false)
  const signedIn = useSignedIn()
  const navItems = data?.navItems || []
  const nav = (
    <>
      {sections.map((section) => (
        <Link href={getSectionHref(section)} key={section.id} onClick={() => setOpen(false)}>
          {section.name}
        </Link>
      ))}
      {navItems.map(({ link }, i) => {
        return <CMSLink key={i} {...link} appearance="link" />
      })}
    </>
  )

  const sourcesLink = (
    <Link
      className="site-nav__sources"
      href={signedIn ? SOURCES_HREF : '/fuentes'}
      onClick={() => setOpen(false)}
      prefetch={false}
    >
      Fuentes
    </Link>
  )

  return (
    <div className="site-nav-wrap">
      <nav aria-label="Secciones principales" className="site-nav ep-container">
        <div className="site-nav__links">{nav}{sourcesLink}</div>
        <div className="site-nav__tools">
          <ModeSwitch />
          {showEditionLink &&
            (signedIn ? (
              <>
                <Link className="site-nav__edition" href={EDITION_HREF} prefetch={false}>
                  Tu edición
                </Link>
                <form action="/salir" className="site-nav__account" method="post">
                  <button type="submit">Salir</button>
                </form>
              </>
            ) : (
              <>
                <a className="site-nav__account" href={`/entrar?volver=${encodeURIComponent(EDITION_HREF)}`}>
                  Entrar
                </a>
                <Link className="site-nav__edition" href={SIGN_IN_HREF} prefetch={false}>
                  Crear cuenta
                </Link>
              </>
            ))}
          <Link className="site-nav__reader" href={READER_HREF} prefetch={false}>
            Mi Lector
          </Link>
          <ThemeSelector />
          <Link className="site-nav__search" href="/search">
            <span className="sr-only">Buscar</span>
            <SearchIcon aria-hidden className="w-5" />
          </Link>
          <button
            aria-expanded={open}
            aria-label={open ? 'Cerrar navegación' : 'Abrir navegación'}
            className="site-nav__menu"
            onClick={() => setOpen((value) => !value)}
            type="button"
          >
            {open ? <X aria-hidden className="w-5" /> : <Menu aria-hidden className="w-5" />}
          </button>
        </div>
      </nav>
      <nav aria-label="Navegación móvil" className={open ? 'mobile-nav is-open' : 'mobile-nav'}>
        <div className="ep-container">
          {nav}
          {showEditionLink && (
            <Link href={EDITION_HREF} onClick={() => setOpen(false)} prefetch={false}>
              Tu edición
            </Link>
          )}
          <Link href={READER_HREF} onClick={() => setOpen(false)} prefetch={false}>
            Mi Lector
          </Link>
          {sourcesLink}
          <Link href="/search" onClick={() => setOpen(false)}>
            Buscar
          </Link>
        </div>
      </nav>
    </div>
  )
}
