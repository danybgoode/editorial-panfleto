import { MODE_COOKIE, type ReadingMode } from '@/lib/lector/river'

// Where the header and footer point. One place, so the strip, the menu and the footer can't drift apart.
export const LINKS = {
  assistant: '/conectar',
  cortes: '/cortes',
  createAccount: '/tu-edicion/conectar',
  lector: '/lector',
  myLector: 'https://app.panfleto.com.mx/feeds',
  mySources: '/tu-edicion/fuentes',
  portada: '/',
  search: '/search',
  signIn: `/entrar?volver=${encodeURIComponent('/tu-edicion')}`,
  signOut: '/salir',
  sources: '/fuentes',
} as const

export const MY_LECTOR_HOST = 'app.panfleto.com.mx'

// Panfleto's own accounts: the channels connected to its Buffer (feeder's panfleto account), where the cortes go.
export const SOCIAL = [
  { handle: '@panfleto_news', href: 'https://www.instagram.com/panfleto_news/', name: 'Instagram' },
  { handle: '@panfleto_news', href: 'https://www.threads.com/@panfleto_news', name: 'Threads' },
  { handle: '@panfletomx', href: 'https://x.com/panfletomx', name: 'X' },
] as const

// `/` opens the reading mode used last (src/proxy.ts); a click on Portada or Lector remembers the choice first.
export const rememberMode = (mode: ReadingMode) => {
  document.cookie = `${MODE_COOKIE}=${mode}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
}

export const readCookie = (name: string) =>
  document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)

// The header is cached for everyone, so "signed in" comes from a readable hint cookie set at sign-in
// (lib/auth0/cookies.ts). It grants nothing; every page with reader data opens the sealed session.
export const SIGNED_IN_HINT = 'panfleto_sesion'
