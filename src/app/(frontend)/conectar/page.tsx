import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'

export const dynamic = 'force-dynamic'

const MCP_URL = 'https://panfleto.com.mx/mcp'
const SETTINGS_URL = 'https://app.panfleto.com.mx/integrations'

type McpOutcome = { kind: 'ok'; token: string } | { kind: 'token' | 'unavailable' }

// The reader's MCP credential, made or reused by fluxonline (the "Panfleto MCP" key of their account).
async function loadMcpToken(readerKey: string): Promise<McpOutcome> {
  const endpoint = process.env.ACCOUNTS_URL?.trim().replace(/\/session$/, '/mcp-key')
  const key = process.env.ACCOUNTS_CONNECTOR_KEY?.trim()
  if (!endpoint || !key) return { kind: 'unavailable' }
  try {
    const res = await fetch(endpoint, {
      body: JSON.stringify({ token: readerKey }),
      cache: 'no-store',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 401) return { kind: 'token' }
    if (!res.ok) return { kind: 'unavailable' }
    const { token } = (await res.json()) as { token?: string }
    return typeof token === 'string' ? { kind: 'ok', token } : { kind: 'unavailable' }
  } catch {
    return { kind: 'unavailable' }
  }
}

function Snippet({ label, value }: { label: string; value: string }) {
  return (
    <div className="mcp-snippet">
      <p className="mcp-snippet__label">{label}</p>
      <pre>
        <code>{value}</code>
      </pre>
    </div>
  )
}

// Tus fuentes dentro de Claude, Cursor y otros asistentes (MCP). Prefilled: copy, paste, done.
export default async function ConnectAssistantPage() {
  const reader = resolvePersonalizedReader((await cookies()).get(SESSION_COOKIE)?.value)

  const intro = (
    <section className="front-context">
      <p>Conectar</p>
      <h1>Tus fuentes, dentro de tu asistente.</h1>
      <p>
        Con el conector MCP de Panfleto, Claude, Cursor y otros asistentes leen tus fuentes: «¿qué pasó hoy
        en economía?», «resúmeme lo que cubrieron varios medios». Solo lectura de tu cuenta, nada más.
      </p>
    </section>
  )

  if (!reader) {
    return (
      <div className="ep-container">
        {intro}
        <section className="empty-state">
          <p>
            Necesitas una cuenta para conectarlo: es tu lista de fuentes la que tu asistente va a leer.{' '}
            <Link href="/unete?volver=/conectar" prefetch={false}>
              Crea tu cuenta
            </Link>{' '}
            o{' '}
            {/* /entrar redirects to Auth0: a full page load, not a client-side navigation. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/entrar?volver=/conectar">entra</a>.
          </p>
        </section>
      </div>
    )
  }

  const outcome = await loadMcpToken(reader.key)
  if (outcome.kind === 'token') redirect('/tu-edicion/salir')

  return (
    <div className="ep-container">
      {intro}
      {outcome.kind !== 'ok' ? (
        <section className="empty-state">
          <p>
            panfleto no está respondiendo ahora mismo. Inténtalo en unos minutos, o copia tu token desde{' '}
            <a href={SETTINGS_URL}>tu lector → Ajustes → Integraciones</a>.
          </p>
        </section>
      ) : (
        <section className="mcp-setup">
          <Snippet
            label="Claude (claude.ai o la app): Ajustes → Conectores → Agregar conector personalizado, y pega esta URL"
            value={`${MCP_URL}?token=${outcome.token}`}
          />
          <Snippet
            label="Claude Code: corre esto en tu terminal"
            value={`claude mcp add --transport http panfleto ${MCP_URL} --header "Authorization: Bearer ${outcome.token}"`}
          />
          <Snippet
            label="Cursor y otros clientes MCP: agrégalo a tu mcp.json"
            value={JSON.stringify(
              { mcpServers: { panfleto: { headers: { Authorization: `Bearer ${outcome.token}` }, url: MCP_URL } } },
              null,
              2,
            )}
          />
          <p className="mcp-setup__note">
            Este token es solo para tu asistente: es distinto del que usa este sitio. Si lo compartiste por
            error, cámbialo en <a href={SETTINGS_URL}>tu lector → Ajustes → Integraciones</a> y vuelve aquí.
          </p>
        </section>
      )}
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Conecta tus fuentes de Panfleto a Claude, Cursor y otros asistentes con MCP.',
  robots: { follow: false, index: false },
  title: 'Conecta tu asistente',
}
