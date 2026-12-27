import type { MetadataRoute } from 'next';
import { resolveSiteUrl } from '@/lib/seo.server';

export default function robots(): MetadataRoute.Robots {
  const siteUrl = resolveSiteUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/buscar', '/canchas/'],
        disallow: [
          '/api/',
          '/admin',
          '/gestion',
          '/checkout',
          '/mis-reservas',
          '/perfil',
          '/reservas/retorno',
          '/login',
          '/registro',
          '/verificar-email',
          '/olvide-contrasena',
          '/restablecer-contrasena',
          '/offline',
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
