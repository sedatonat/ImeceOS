import type { MetadataRoute } from 'next';
import { tx, uiLang } from '@/lib/tx';

// Web app that can be added to the home screen (PWA): opens full screen on phone and tablet.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ImeceOS',
    short_name: 'ImeceOS',
    description: tx('One platform for construction and EPC companies'),
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#0E1219',
    theme_color: '#0E1219',
    lang: uiLang(),
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
