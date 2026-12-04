'use client'

import React from 'react'

import { useTheme } from '@/providers/Theme'
import type { ThemePreference } from '@/providers/Theme/types'

const OPTIONS: Array<[ThemePreference, string]> = [
  ['system', 'Sistema'],
  ['light', 'Claro'],
  ['dark', 'Oscuro'],
]

// Light, dark or the system's, as three plain choices.
export function FooterTheme() {
  const { setTheme, theme } = useTheme()
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => setMounted(true), [])
  const current = mounted ? (theme ?? 'system') : 'system'
  return (
    <div aria-label="Tema" className="site-footer__theme" role="group">
      <span>Tema:</span>
      {OPTIONS.map(([value, label]) => (
        <button aria-pressed={current === value} key={value} onClick={() => setTheme(value)} type="button">
          {label}
        </button>
      ))}
    </div>
  )
}
