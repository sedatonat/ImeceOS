import type { Viewport } from 'next';
import Phone from './Phone';

// Kept on the phone by the service worker, so it must hold no data: the lists come from /api/field.
export const dynamic = 'force-dynamic';
export const viewport: Viewport = { themeColor: '#16181a', viewportFit: 'cover', width: 'device-width', initialScale: 1 };
export default function PhonePage() { return <Phone />; }
