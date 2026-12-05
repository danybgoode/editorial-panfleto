import type { Metadata } from 'next'
import { getServerSideURL } from './getURL'
import { siteName } from './editorial'
import { shareImagePath } from '@/lib/season'

const defaultOpenGraph = (): NonNullable<Metadata['openGraph']> => ({
  type: 'website',
  description: 'Periodismo, ensayo y cultura pública desde PANFLETO.',
  images: [
    {
      url: `${getServerSideURL()}${shareImagePath()}`,
      width: 1200,
      height: 630,
      alt: 'PANFLETO',
    },
  ],
  siteName,
  title: siteName,
})

export const mergeOpenGraph = (og?: Metadata['openGraph']): Metadata['openGraph'] => {
  const defaults = defaultOpenGraph()
  return {
    ...defaults,
    ...og,
    images: og?.images ? og.images : defaults.images,
  }
}
