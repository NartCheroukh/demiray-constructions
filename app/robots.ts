import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/dev/', '/api/auth/', '/hesabim', '/sepet', '/sifre-sifirla'] },
    sitemap: 'https://demiraytedarik.com/sitemap.xml',
  };
}
