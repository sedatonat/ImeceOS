/** @type {import('next').NextConfig} */
const pkg = require('./package.json');
const legacy = require('./legacy-routes');
module.exports = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep the Turkish dictionary out of the browser bundles (see src/locales/tr/client.ts). Needs webpack: package.json builds with --webpack.
  webpack(config, { isServer, webpack }) {
    if (!isServer) config.plugins.push(new webpack.NormalModuleReplacementPlugin(/locales[\\/]tr[\\/]index$/, require('path').resolve(__dirname, 'src/locales/tr/client.ts')));
    // Links do not prepare their page in advance (see src/components/Link.tsx).
    // First in the list: Next's own 'next' alias would win otherwise.
    config.resolve.alias = { 'next/link$': require('path').resolve(__dirname, 'src/components/Link.tsx'), ...config.resolve.alias };
    // A form action that ends with a redirect keeps what is on the page (see src/lib/call-server.ts).
    if (!isServer) config.resolve.alias[`${require.resolve('next/dist/client/app-call-server')}$`] = require('path').resolve(__dirname, 'src/lib/call-server.ts');
    return config;
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA || '',
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  // The schema (private/sema.html) and 3D warehouse (private/ambar3d.html) pages are read only after the session check; include them in the bundle.
  // Equipment was split off from Site (board decision 36): the old address goes to the new module.
  async redirects() {
    const to = (source, destination) => ({ source, destination, permanent: false });
    return [to('/app/saha/ekipman', '/app/equipment/assets'), ...legacy.pages.map(([a, b]) => to(a, b))];
  },
  async rewrites() { return { beforeFiles: legacy.api.map(([source, destination]) => ({ source, destination })) }; },
  // Security headers. The 3D warehouse and the schema open in a same-origin iframe (SAMEORIGIN). The browser blocks everything the
  // policy below does not name: a page that needs another outside address (script, picture server, map) must add it here first.
  async headers() {
    const sb = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const sbWs = sb.replace(/^http/, 'ws');
    const dev = process.env.NODE_ENV !== 'production'; // `next dev` builds its scripts in the browser
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''} https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://challenges.cloudflare.com`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      `media-src 'self' blob: ${sb}`.trim(), // sound and video added to a non-conformance
      `connect-src 'self' ${sb} ${sbWs} https://tiles.openfreemap.org https://*.openfreemap.org`.replace(/\s+/g, ' ').trim(),
      "worker-src 'self' blob:",
      "frame-src 'self' https://challenges.cloudflare.com",
      "frame-ancestors 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), serial=(), hid=(), midi=()' },
        { key: 'Content-Security-Policy', value: csp },
      ],
    }];
  },
  outputFileTracingIncludes: { '/api/sema': ['./private/**'], '/api/ambar3d': ['./private/**'] },
  experimental: { serverActions: { bodySizeLimit: '12mb' } },
};
