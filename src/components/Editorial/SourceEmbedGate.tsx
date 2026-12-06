import React from 'react'

import { probeEmbeddable } from '@/lib/personalized/embed'
import { getServerSideURL } from '@/utilities/getURL'

import { SourceEmbed } from './SourceEmbed'

// Asks the publisher whether its page may be framed, then renders the panel. Meant to sit inside <Suspense>
// with the panel's "pending" state as the fallback, so the answer (up to a few seconds when a publisher is
// slow) never holds up the article text above it.

// The host this page is served on: a publisher's frame-ancestors allow-list is checked against it, and this site
// answers on more than one host (production, Vercel previews). Taken from the deployment, not the request: the house
// story pages are static (6 Dec 2026), and reading request headers in a static render fails the whole page (500).
const ownOrigin = () =>
  process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : getServerSideURL()

export async function SourceEmbedGate({ sourceLabel, url }: { sourceLabel: string; url: string }) {
  const verdict = await probeEmbeddable(url, { ownOrigin: ownOrigin() })
  return <SourceEmbed sourceLabel={sourceLabel} url={url} verdict={verdict} />
}
