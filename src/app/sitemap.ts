import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = { en: 'https://www.imeceos.app/', tr: 'https://www.imeceos.app/?lang=tr' };
  return Object.values(languages).map((url) => ({ url, alternates: { languages } }));
}
