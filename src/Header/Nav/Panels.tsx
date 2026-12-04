'use client'

import Link from 'next/link'
import React from 'react'

import { setHouseLayer } from '@/app/(frontend)/tu-edicion/actions'
import { CMSLink } from '@/components/Link'
import { HOUSE_LAYER_COOKIE_NAME } from '@/lib/house/cookie'
import { parseHouseLayer, type HouseLayerMode } from '@/lib/house/layer-mode'
import type { Header as HeaderType, Section } from '@/payload-types'
import { useTheme } from '@/providers/Theme'
import type { ThemePreference } from '@/providers/Theme/types'
import { getSectionHref } from '@/utilities/editorial'

import { LINKS, MY_LECTOR_HOST, readCookie, rememberMode } from './links'

const THEME_LABEL: Record<ThemePreference, string> = { dark: 'Oscuro', light: 'Claro', system: 'Sistema' }
const NEXT_THEME: Record<ThemePreference, ThemePreference> = { dark: 'system', light: 'dark', system: 'light' }

function ThemeItem() {
  const { setTheme, theme } = useTheme()
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => setMounted(true), [])
  const current: ThemePreference = mounted ? (theme ?? 'system') : 'system'
  return (
    <button className="panel__item" onClick={() => setTheme(NEXT_THEME[current])} type="button">
      Tema <span className="panel__note">{THEME_LABEL[current]}</span>
    </button>
  )
}

const HOUSE_LABEL: Record<HouseLayerMode, string> = { auto: 'Automática', off: 'Nunca', on: 'Siempre' }
const NEXT_HOUSE: Record<HouseLayerMode, string> = { auto: '1', off: 'auto', on: '0' }

// The Edición Panfleto band on the reader's Portada: automatic (only when it adds something), always, never.
function HouseLayerItem({ pathname }: { pathname: string }) {
  const [mode, setMode] = React.useState<HouseLayerMode>('auto')
  React.useEffect(() => setMode(parseHouseLayer(readCookie(HOUSE_LAYER_COOKIE_NAME))), [])
  return (
    <form action={setHouseLayer}>
      <input name="show" type="hidden" value={NEXT_HOUSE[mode]} />
      <input name="volver" type="hidden" value={pathname} />
      <button className="panel__item" type="submit">
        Edición Panfleto en mi portada <span className="panel__note">{HOUSE_LABEL[mode]}</span>
      </button>
    </form>
  )
}

const ExternalLector = ({ onNavigate }: { onNavigate: () => void }) => (
  <a className="panel__item" href={LINKS.myLector} onClick={onNavigate} rel="noopener">
    Mi Lector ↗ <span className="panel__note">{MY_LECTOR_HOST}</span>
  </a>
)

export function AccountPanel({ onNavigate, pathname }: { onNavigate: () => void; pathname: string }) {
  return (
    <div className="panel panel--account" id="site-account">
      <div className="panel__inner ep-container">
        <p className="panel__heading">Tu cuenta</p>
        <Link className="panel__item" href={LINKS.portada} onClick={() => (rememberMode('portada'), onNavigate())}>
          Tu edición
        </Link>
        <Link className="panel__item" href={LINKS.mySources} onClick={onNavigate} prefetch={false}>
          Mis fuentes
        </Link>
        <ExternalLector onNavigate={onNavigate} />
        <Link className="panel__item" href={LINKS.assistant} onClick={onNavigate}>
          Conecta tu asistente
        </Link>
        <HouseLayerItem pathname={pathname} />
        <ThemeItem />
        <form action={LINKS.signOut} method="post">
          <button className="panel__item" type="submit">
            Salir
          </button>
        </form>
      </div>
    </div>
  )
}

export function MenuPanel({
  accounts,
  extraLinks,
  onNavigate,
  sections,
  signedIn,
}: {
  accounts: boolean
  extraLinks: NonNullable<HeaderType['navItems']>
  onNavigate: () => void
  sections: Section[]
  signedIn: boolean
}) {
  return (
    <nav aria-label="Menú" className="panel panel--menu" id="site-menu">
      <div className="panel__inner panel__columns ep-container">
        <div className="panel__group">
          <p className="panel__heading">Leer</p>
          <Link className="panel__item" href={LINKS.portada} onClick={() => (rememberMode('portada'), onNavigate())}>
            {signedIn ? 'Tu edición' : 'Portada'}
          </Link>
          <Link className="panel__item" href={LINKS.lector} onClick={() => (rememberMode('lector'), onNavigate())}>
            Lector
          </Link>
          <Link className="panel__item" href={LINKS.cortes} onClick={onNavigate}>
            Ediciones del día
          </Link>
          <Link className="panel__item" href={LINKS.search} onClick={onNavigate}>
            Buscar
          </Link>
        </div>
        {sections.length > 0 && (
          <div className="panel__group">
            <p className="panel__heading">Secciones</p>
            {sections.map((section) => (
              <Link className="panel__item" href={getSectionHref(section)} key={section.id} onClick={onNavigate}>
                {section.name}
              </Link>
            ))}
          </div>
        )}
        <div className="panel__group">
          <p className="panel__heading">Panfleto</p>
          <Link className="panel__item" href={signedIn ? LINKS.mySources : LINKS.sources} onClick={onNavigate} prefetch={false}>
            {signedIn ? 'Mis fuentes' : 'Fuentes'}
          </Link>
          {accounts && !signedIn && (
            <>
              <a className="panel__item" href={LINKS.signIn}>
                Entrar
              </a>
              <Link className="panel__item" href={LINKS.createAccount} onClick={onNavigate} prefetch={false}>
                Crear cuenta
              </Link>
            </>
          )}
          <Link className="panel__item" href={LINKS.assistant} onClick={onNavigate}>
            Conecta tu asistente
          </Link>
          <ExternalLector onNavigate={onNavigate} />
          {extraLinks.map(({ link }, i) => (
            <CMSLink className="panel__item" key={i} {...link} appearance="inline" />
          ))}
          <ThemeItem />
        </div>
      </div>
    </nav>
  )
}
