import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)
import { redirects } from './redirects'

const NEXT_PUBLIC_SERVER_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : process.env.NEXT_PUBLIC_SERVER_URL || process.env.__NEXT_PRIVATE_ORIGIN || 'http://localhost:3000'
const mediaRemotePatterns = [process.env.S3_ENDPOINT]
  .filter((item): item is string => Boolean(item))
  .map((item) => {
    const url = new URL(item)

    return {
      hostname: url.hostname,
      protocol: url.protocol.replace(':', '') as 'http' | 'https',
    }
  })

const nextConfig: NextConfig = {
  // The Oracle VM runs the standalone server (Dockerfile sets NEXT_STANDALONE; deploy/oci/site).
  ...(process.env.NEXT_STANDALONE ? { output: 'standalone' as const } : {}),
  // Temporarily required on Windows until Next.js fixes Turbopack Sass resolution.
  // See: https://github.com/vercel/next.js/issues/86431
  sassOptions: {
    loadPaths: ['./node_modules/@payloadcms/ui/dist/scss/'],
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
    qualities: [100],
    remotePatterns: [
      {
        hostname: '**.public.blob.vercel-storage.com',
        protocol: 'https',
      },
      ...mediaRemotePatterns,
      ...[NEXT_PUBLIC_SERVER_URL /* 'https://example.com' */].map((item) => {
        const url = new URL(item)

        return {
          hostname: url.hostname,
          protocol: url.protocol.replace(':', '') as 'http' | 'https',
        }
      }),
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  // The share card reads its font from disk; tracing does not see a path built at runtime.
  outputFileTracingIncludes: {
    '/edicion/**': ['./src/assets/fonts/*.ttf', './src/assets/seasonal/*.png'],
    // The cards and the reels' layers read the font from disk. ffmpeg itself runs on the VM (lib/reels/pipeline.ts).
    '/cortes/**': ['./src/assets/fonts/*.ttf', './src/assets/seasonal/*.png'],
  },
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: '/tu-edicion/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, max-age=0, must-revalidate' },
        ],
      },
    ]
  },
  redirects,
  // panfleto's MCP server runs beside the reader (fluxonline's landing service); panfleto.com.mx/mcp is its
  // public address. /api/* belongs to Payload here, hence the short path.
  async rewrites() {
    return [{ destination: 'https://panfleto.win/api/mcp', source: '/mcp' }]
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
