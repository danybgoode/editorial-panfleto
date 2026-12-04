import type { NextConfig } from 'next'

import { sectionAliasRedirects } from './src/lib/taxonomy'

export const redirects: NextConfig['redirects'] = async () => {
  const internetExplorerRedirect = {
    destination: '/ie-incompatible.html',
    has: [
      {
        type: 'header' as const,
        key: 'user-agent',
        value: '(.*Trident.*)', // all ie browsers
      },
    ],
    permanent: false,
    source: '/:path((?!ie-incompatible.html$).*)', // all pages except the incompatibility page
  }

  // Sections used to be addressed by their feed category in English (/sections/tech); one Spanish address now.
  const sectionAliases = sectionAliasRedirects().map(({ from, to }) => ({
    destination: `/sections/${to}`,
    permanent: true,
    source: `/sections/${from}`,
  }))

  return [internetExplorerRedirect, ...sectionAliases]
}
