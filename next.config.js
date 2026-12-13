/** @type {import('next').NextConfig} */
const pkg = require('./package.json');
const legacy = require('./legacy-routes');
module.exports = {
  reactStrictMode: true,
  // Keep the Turkish dictionary out of the browser bundles (see src/locales/tr/client.ts).
  webpack(config, { isServer, webpack }) {
    if (!isServer) config.plugins.push(new webpack.NormalModuleReplacementPlugin(/locales[\\/]tr[\\/]index$/, require('path').resolve(__dirname, 'src/locales/tr/client.ts')));
    return config;
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA || '',
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  // Şema (private/sema.html) ve 3D ambar (private/ambar3d.html) sayfaları yalnız oturum kontrolünden sonra okunur; pakete dahil edilsin.
  // Ekipman Saha'dan ayrıldı (Kurul 36): eski adres yeni modüle gider.
  async redirects() {
    const to = (source, destination) => ({ source, destination, permanent: false });
    return [to('/app/saha/ekipman', '/app/equipment/assets'), ...legacy.pages.map(([a, b]) => to(a, b))];
  },
  async rewrites() { return { beforeFiles: legacy.api.map(([source, destination]) => ({ source, destination })) }; },
  // Güvenlik başlıkları. 3D ambar ve şema aynı kökenden iframe ile açılır (SAMEORIGIN). CSP önce yalnız raporlar
  // (Report-Only): ihlal tarayıcı konsoluna düşer, hiçbir şey kırılmaz; temiz görülünce Content-Security-Policy yapılır.
  async headers() {
    const sb = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const sbWs = sb.replace(/^http/, 'ws');
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://challenges.cloudflare.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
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
        { key: 'Content-Security-Policy-Report-Only', value: csp },
      ],
    }];
  },
  experimental: { serverActions: { bodySizeLimit: '12mb' }, outputFileTracingIncludes: { '/api/sema': ['./private/**'], '/api/ambar3d': ['./private/**'] } },
};
