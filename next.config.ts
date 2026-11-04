import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  experimental: {
    // Allow longer streaming responses
  },
  // These office-parsers are server-only and pull optional native/cloud deps
  // (node-pptx-parser → unzipper → a lazy `require('@aws-sdk/client-s3')` for
  // its S3 source, which we never use). Keep them out of the bundle so the
  // build doesn't try to statically resolve that dead code path — they're
  // require()'d at runtime on the server instead.
  serverExternalPackages: ['node-pptx-parser', 'mammoth', 'exceljs'],
  // Proxy the boss dashboard's API calls to the Office Engine daemon (no CORS).
  // Override with AI_OFFICE_ENGINE_ORIGIN if the engine runs elsewhere.
  async rewrites() {
    const engineOrigin = process.env.AI_OFFICE_ENGINE_ORIGIN ?? 'http://127.0.0.1:8890'
    return [{ source: '/engine/:path*', destination: `${engineOrigin}/:path*` }]
  },
  turbopack: {
    root: __dirname,
  },
  // Prevent agent file writes in .claude/ from triggering HMR (webpack fallback)
  webpack: (config) => {
    config.watchOptions = {
      ...config.watchOptions,
      ignored: [
        ...(Array.isArray(config.watchOptions?.ignored) ? config.watchOptions.ignored : []),
        '**/.claude/**',
        '**/.playwright-mcp/**',
      ],
    }
    return config
  },
}

export default nextConfig
