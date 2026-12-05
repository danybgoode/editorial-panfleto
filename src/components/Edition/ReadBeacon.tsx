'use client'

import React from 'react'

const KEY = 'panfleto_contados'
const AFTER_MS = 8000

// Counts this story as read for "Lo más leído" (lib/reads.ts): once per browser per day, and only after it has been
// open and visible for a few seconds, so a bounce isn't a read. Renders nothing.
export const ReadBeacon: React.FC<{ url: string }> = ({ url }) => {
  React.useEffect(() => {
    if (!url) return
    const day = new Date().toISOString().slice(0, 10)
    let timer: ReturnType<typeof setTimeout> | undefined
    const send = () => {
      try {
        const counted = JSON.parse(window.localStorage.getItem(KEY) || '{}') as Record<string, string[]>
        const today = counted[day] || []
        if (today.includes(url)) return
        window.localStorage.setItem(KEY, JSON.stringify({ [day]: [...today, url].slice(-200) }))
      } catch {
        // Storage blocked: count anyway; at worst a reload counts twice.
      }
      const body = JSON.stringify({ url })
      if (!navigator.sendBeacon?.('/leido', new Blob([body], { type: 'application/json' }))) {
        void fetch('/leido', { body, headers: { 'Content-Type': 'application/json' }, keepalive: true, method: 'POST' })
      }
    }
    const arm = () => {
      clearTimeout(timer)
      if (document.visibilityState === 'visible') timer = setTimeout(send, AFTER_MS)
    }
    arm()
    document.addEventListener('visibilitychange', arm)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', arm)
    }
  }, [url])
  return null
}
