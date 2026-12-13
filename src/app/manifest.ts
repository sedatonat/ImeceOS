import type { MetadataRoute } from 'next';

// Ana ekrana eklenebilir web uygulaması (PWA): telefonda ve tablette tam ekran açılır.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ImeceOS',
    short_name: 'ImeceOS',
    description: 'İnşaat ve EPC firmaları için tek platform',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#0E1219',
    theme_color: '#0E1219',
    lang: 'tr',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
