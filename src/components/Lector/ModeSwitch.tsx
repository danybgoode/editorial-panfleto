'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

import { MODE_COOKIE, type ReadingMode } from '@/lib/lector/river'

// Portada | Lector. The same header in every state; only the content changes. The choice is remembered in a
// readable cookie (set here, on click, before navigating) so `/` opens the mode used last — the proxy reads it.
const remember = (mode: ReadingMode) => {
  document.cookie = `${MODE_COOKIE}=${mode}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
}

export const ModeSwitch: React.FC = () => {
  const pathname = usePathname()
  // `/` is rewritten to whichever mode was used last, but the address bar still says `/`: ask the cookie.
  const [remembered, setRemembered] = React.useState<ReadingMode>('portada')
  React.useEffect(() => {
    setRemembered(document.cookie.split('; ').includes(`${MODE_COOKIE}=lector`) ? 'lector' : 'portada')
  }, [pathname])
  const current: ReadingMode = pathname?.startsWith('/lector')
    ? 'lector'
    : pathname === '/'
      ? remembered
      : 'portada'

  return (
    <div aria-label="Modo de lectura" className="mode-switch" role="group">
      <Link
        aria-current={current === 'portada' ? 'page' : undefined}
        className={current === 'portada' ? 'is-active' : undefined}
        href="/"
        onClick={() => remember('portada')}
        prefetch={false}
      >
        Portada
      </Link>
      <Link
        aria-current={current === 'lector' ? 'page' : undefined}
        className={current === 'lector' ? 'is-active' : undefined}
        href="/lector"
        onClick={() => remember('lector')}
        prefetch={false}
      >
        Lector
      </Link>
    </div>
  )
}
