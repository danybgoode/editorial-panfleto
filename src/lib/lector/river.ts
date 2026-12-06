// The Lector: the same sources as the Portada, in the order they happened (Panfleto consolidation P3).
//
// Portada is edited and ranked; Lector is chronological and complete. Signed out, the river is the house
// catalog (what the newsroom publishes and imports from its validated sources). Signed in, it's the reader's
// own Miniflux river, with "Lector completo" one click away at app.panfleto.com.mx.

export type RiverItem = {
  // Links to the original publisher rather than a page on this site.
  external?: boolean
  href: string
  key: string
  publishedAt: string
  source: string
  title: string
  unread?: boolean
}

export type RiverDay = { items: RiverItem[]; label: string }

const dayKey = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { day: '2-digit', month: '2-digit', timeZone, year: 'numeric' }).format(
    new Date(iso),
  )

// Groups an already-sorted (newest first) river into days in Mexico City time: "Hoy", "Ayer", then dates.
export const groupRiverByDay = (
  items: RiverItem[],
  now = Date.now(),
  timeZone = 'America/Mexico_City',
): RiverDay[] => {
  const today = dayKey(new Date(now).toISOString(), timeZone)
  const yesterday = dayKey(new Date(now - 24 * 60 * 60 * 1000).toISOString(), timeZone)
  const days: RiverDay[] = []
  let currentKey = ''

  for (const item of items) {
    if (Number.isNaN(new Date(item.publishedAt).getTime())) continue
    const key = dayKey(item.publishedAt, timeZone)
    if (key !== currentKey) {
      currentKey = key
      const label =
        key === today
          ? 'Hoy'
          : key === yesterday
            ? 'Ayer'
            : new Intl.DateTimeFormat('es-MX', {
                day: 'numeric',
                month: 'long',
                timeZone,
                weekday: 'long',
              }).format(new Date(item.publishedAt))
      days.push({ items: [], label })
    }
    days[days.length - 1].items.push(item)
  }

  return days
}

export const formatRiverTime = (iso: string, timeZone = 'America/Mexico_City') =>
  new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso))

// ── The reading mode, remembered ─────────────────────────────────────────────────────────────────────
// A readable cookie the mode switch sets on click; the proxy reads it so `/` opens the mode used last.

export const MODE_COOKIE = 'panfleto_modo'
export type ReadingMode = 'lector' | 'portada'

export const readMode = (value: string | undefined): ReadingMode => (value === 'lector' ? 'lector' : 'portada')

// Where a request for `/` or `/lector` really goes. Pure, so the proxy's one decision is testable.
export const routeFor = (
  pathname: string,
  { mode, signedIn }: { mode: ReadingMode; signedIn: boolean },
): string | null => {
  if (pathname === '/') {
    if (mode === 'lector') return signedIn ? '/lector/tuyo' : '/lector'
    return signedIn ? '/tu-edicion' : null
  }
  if (pathname === '/lector') return signedIn ? '/lector/tuyo' : null
  // A section: the static house page for everyone else, the reader's own (dynamic) page for a signed-in reader.
  const section = /^\/sections\/([^/]+)\/?$/.exec(pathname)
  if (section && signedIn) return `/tu-edicion/seccion/${section[1]}`
  return null
}
