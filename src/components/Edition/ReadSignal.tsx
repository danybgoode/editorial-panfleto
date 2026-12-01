'use client'

import React from 'react'

import { parseSignals, recordSignal, SIGNALS_KEY } from '@/lib/house/signals'

// Counts one read of this section in the visitor's own browser (see lib/house/signals.ts). Renders nothing.
export const ReadSignal: React.FC<{ section: string }> = ({ section }) => {
  React.useEffect(() => {
    try {
      const next = recordSignal(parseSignals(window.localStorage.getItem(SIGNALS_KEY)), section)
      window.localStorage.setItem(SIGNALS_KEY, JSON.stringify(next))
    } catch {
      // Private mode or storage blocked: the picker just starts from every section.
    }
  }, [section])
  return null
}
