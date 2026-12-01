'use client'

import React from 'react'

// Sign-in inside the installed app (iOS home-screen PWA). See lib/auth0/handoff.ts for why the session can't
// simply arrive by cookie. In a normal browser tab this component does nothing at all.
//
// In the app, a tap on any /entrar or /unete link is intercepted: we start a handoff, show its code, and the
// "Continuar" button opens the sign-in in a browser sheet (a real tap, so iOS doesn't block the window). While
// the sheet is open we poll; the moment it's confirmed (or the reader closes the sheet and comes back) the app
// collects the session and reloads signed in.

type Phase =
  | { kind: 'idle' }
  | { code: string; kind: 'ready'; url: string }
  | { code: string; kind: 'waiting' }
  | { kind: 'expired' }
  | { kind: 'error' }

const POLL_MS = 2000
const GIVE_UP_MS = 10 * 60 * 1000

const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true)

const signInTarget = (anchor: HTMLAnchorElement) => {
  try {
    const url = new URL(anchor.href, window.location.href)
    if (url.origin !== window.location.origin) return null
    if (url.pathname !== '/entrar' && url.pathname !== '/unete') return null
    return {
      registro: url.pathname === '/unete' || url.searchParams.get('registro') === '1',
      volver: url.searchParams.get('volver') || window.location.pathname,
    }
  } catch {
    return null
  }
}

export function AppSignIn() {
  const [phase, setPhase] = React.useState<Phase>({ kind: 'idle' })
  const startedAt = React.useRef(0)

  // Intercept sign-in links, only in the installed app.
  React.useEffect(() => {
    if (!isStandalone()) return
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      const target = anchor && signInTarget(anchor)
      if (!target) return
      event.preventDefault()
      void fetch('/auth/app/start', {
        body: JSON.stringify(target),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
        .then((data: { code: string; url: string }) => setPhase({ code: data.code, kind: 'ready', url: data.url }))
        .catch(() => setPhase({ kind: 'error' }))
    }
    // Signing out inside the app stays inside the app (see /salir).
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement | null
      if (!form || new URL(form.action, window.location.href).pathname !== '/salir') return
      if (!form.querySelector('input[name="app"]')) {
        const input = document.createElement('input')
        input.type = 'hidden'
        input.name = 'app'
        input.value = '1'
        form.appendChild(input)
      }
    }
    document.addEventListener('click', onClick, true)
    document.addEventListener('submit', onSubmit, true)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('submit', onSubmit, true)
    }
  }, [])

  // While the sheet is open: poll, and check at once when the reader comes back to the app.
  React.useEffect(() => {
    if (phase.kind !== 'waiting') return
    let stopped = false
    const check = async () => {
      if (stopped) return
      if (Date.now() - startedAt.current > GIVE_UP_MS) {
        setPhase({ kind: 'expired' })
        return
      }
      try {
        const res = await fetch('/auth/app/reclamar', { cache: 'no-store', method: 'POST' })
        const data = (await res.json()) as { returnTo?: string; status: string }
        if (stopped) return
        if (data.status === 'ok') {
          stopped = true
          window.location.assign(data.returnTo || '/')
        } else if (data.status === 'expired') {
          setPhase({ kind: 'expired' })
        }
      } catch {
        // Offline for a moment: the next tick tries again.
      }
    }
    const timer = window.setInterval(check, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    void check()
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [phase.kind])

  if (phase.kind === 'idle') return null

  const close = () => setPhase({ kind: 'idle' })

  return (
    <div aria-labelledby="app-signin-title" aria-modal="true" className="app-signin" role="dialog">
      <div className="app-signin__panel">
        {phase.kind === 'ready' || phase.kind === 'waiting' ? (
          <>
            <h2 id="app-signin-title">Entrar en la app</h2>
            <p>Tu código:</p>
            <p className="app-handoff__code">{phase.code}</p>
            {phase.kind === 'ready' ? (
              <>
                <p>
                  Se abre una ventana para iniciar sesión. Al terminar, confirma que ves este mismo código y
                  ciérrala: la app entra sola.
                </p>
                <a
                  className="app-signin__go"
                  href={phase.url}
                  onClick={() => {
                    startedAt.current = Date.now()
                    setPhase({ code: phase.code, kind: 'waiting' })
                  }}
                  rel="opener"
                  target="_blank"
                >
                  Continuar
                </a>
              </>
            ) : (
              <p aria-live="polite">Esperando a que confirmes en la ventana de inicio de sesión…</p>
            )}
          </>
        ) : (
          <>
            <h2 id="app-signin-title">{phase.kind === 'expired' ? 'El inicio de sesión venció' : 'Algo falló'}</h2>
            <p>Vuelve a tocar «Entrar» para intentarlo de nuevo.</p>
          </>
        )}
        <button className="app-signin__cancel" onClick={close} type="button">
          {phase.kind === 'waiting' || phase.kind === 'ready' ? 'Cancelar' : 'Cerrar'}
        </button>
      </div>
    </div>
  )
}
