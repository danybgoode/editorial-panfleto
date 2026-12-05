import { getCachedGlobal } from '@/utilities/getGlobals'
import Link from 'next/link'
import React from 'react'

import { CMSLink } from '@/components/Link'
import { LINKS, MY_LECTOR_HOST, SOCIAL } from '@/Header/Nav/links'
import { getSectionHref, siteName } from '@/utilities/editorial'
import { resolveNavSections } from '@/utilities/navSections'

import { FooterTheme } from './FooterTheme'

// Everything the site is, in three columns: how to read it, its sections (the same ones the header strip
// shows), and Panfleto itself, with its social accounts. Links the CMS adds (legal pages) join the last column.
export async function Footer() {
  const footerData = await getCachedGlobal('footer', 1)()
  const sections = await resolveNavSections()
  const navItems = footerData?.navItems || []

  return (
    <footer className="site-footer">
      <div className="ep-container site-footer__grid">
        <div className="site-footer__brand">
          <Link className="site-footer__wordmark" href="/">
            {siteName}
          </Link>
          <p>Las noticias del día, con quién las publicó y dónde leerlas completas.</p>
        </div>

        <nav aria-label="Leer" className="site-footer__nav">
          <h2>Leer</h2>
          <Link href={LINKS.portada}>Portada</Link>
          <Link href={LINKS.lector}>Lector</Link>
          <Link href={LINKS.cortes}>Ediciones del día</Link>
          <Link href={LINKS.search}>Buscar</Link>
        </nav>

        {sections.length > 0 && (
          <nav aria-label="Secciones" className="site-footer__nav">
            <h2>Secciones</h2>
            {sections.map((section) => (
              <Link href={getSectionHref(section)} key={section.id}>
                {section.name}
              </Link>
            ))}
          </nav>
        )}

        <nav aria-label="Panfleto" className="site-footer__nav">
          <h2>Panfleto</h2>
          <Link href={LINKS.sources}>Fuentes</Link>
          <Link href={LINKS.createAccount} prefetch={false}>
            Arma tu edición
          </Link>
          <Link href={LINKS.assistant}>Conecta tu asistente</Link>
          <a href={LINKS.myLector} rel="noopener">
            Mi Lector ↗ <span className="site-footer__note">{MY_LECTOR_HOST}</span>
          </a>
          {SOCIAL.map((account) => (
            <a href={account.href} key={account.name} rel="me noopener">
              {account.name} <span className="site-footer__note">{account.handle}</span>
            </a>
          ))}
          <a href="/cortes/rss.xml">RSS</a>
          {navItems.map(({ link }, i) => (
            <CMSLink key={i} {...link} />
          ))}
        </nav>
      </div>
      <div className="ep-container site-footer__bottom">
        <p>
          © {new Date().getFullYear()} {siteName}.
        </p>
        <FooterTheme />
      </div>
    </footer>
  )
}
