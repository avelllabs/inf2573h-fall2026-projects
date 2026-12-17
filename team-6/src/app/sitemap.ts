import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/env';
import { guides } from '@/lib/guides';
export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/pricing', '/privacy', '/terms', ...guides.map((g) => `/guides/${g.slug}`)].map(
    (path) => ({
      url: siteUrl + path,
      changeFrequency: 'monthly',
      priority: path === '' ? 1 : 0.7,
    }),
  );
}
