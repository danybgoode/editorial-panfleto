import type { Metadata } from 'next'

import { cn } from '@/utilities/ui'
import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import React from 'react'
import Script from 'next/script'

import { AdminBar } from '@/components/AdminBar'
import { AppSignIn } from '@/components/App/AppSignIn'
import { Footer } from '@/Footer/Component'
import { Header } from '@/Header/Component'
import { Providers } from '@/providers'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import { draftMode } from 'next/headers'

import './globals.css'
import { getServerSideURL } from '@/utilities/getURL'
import { iconsFor, shareImagePath } from '@/lib/season'
import { siteName } from '@/utilities/editorial'

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { isEnabled } = await draftMode()

  return (
    <html className={cn(GeistSans.variable, GeistMono.variable)} lang="es" suppressHydrationWarning>
      <head>
        {/* Installed on an iOS home screen: full screen, its own title, a status bar that matches the paper. */}
        <meta content="yes" name="mobile-web-app-capable" />
        <meta content="yes" name="apple-mobile-web-app-capable" />
        <meta content="Panfleto" name="apple-mobile-web-app-title" />
        <meta content="default" name="apple-mobile-web-app-status-bar-style" />
      </head>
      <body>
        <Providers>
          <a className="skip-link" href="#main-content">
            Saltar al contenido
          </a>
          <AdminBar
            adminBarProps={{
              preview: isEnabled,
            }}
          />

          <AppSignIn />
          <Header />
          <main id="main-content">{children}</main>
          <Footer />
        </Providers>
        {/* tally: first-party analytics (page views, Web Vitals, errors; no cookies, no IP). ~/dobby/tally */}
        <Script
          src="https://tally.despachobonsai.com/t.js"
          data-site="editorial-panfleto"
          strategy="afterInteractive"
        />
        {/* Microsoft Clarity (project zpxlf9592e): heatmaps and session recordings. */}
        <Script id="clarity" strategy="afterInteractive">
          {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","zpxlf9592e");`}
        </Script>
      </body>
    </html>
  )
}

// A function, not a constant: the icons and the share card follow the season (lib/season.ts).
export const generateMetadata = (): Metadata => ({
  applicationName: siteName,
  description: 'Periodismo, ensayo y cultura pública desde PANFLETO.',
  icons: iconsFor(),
  manifest: '/site.webmanifest',
  metadataBase: new URL(getServerSideURL()),
  openGraph: mergeOpenGraph(),
  twitter: {
    card: 'summary_large_image',
    images: [shareImagePath()],
    title: siteName,
  },
  title: siteName,
})
