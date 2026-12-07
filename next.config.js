/** @type {import('next').NextConfig} */
const pkg = require('./package.json');
module.exports = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA || '',
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  // Şema (private/sema.html) ve 3D ambar (private/ambar3d.html) sayfaları yalnız oturum kontrolünden sonra okunur; pakete dahil edilsin.
  // Ekipman Saha'dan ayrıldı (Kurul 36): eski adres yeni modüle gider.
  async redirects() { return [{ source: '/app/saha/ekipman', destination: '/app/equipment/assets', permanent: false }]; },
  experimental: { serverActions: { bodySizeLimit: '12mb' }, outputFileTracingIncludes: { '/api/sema': ['./private/**'], '/api/ambar3d': ['./private/**'] } },
};
