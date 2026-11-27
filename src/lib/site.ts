import categoriesJson from '../data/categories.json';

const env = import.meta.env;
const flag = (v: unknown) => String(v ?? '').toLowerCase() === 'true';

export const SITE = {
  name: env.PUBLIC_SITE_NAME || 'GuíaPráctica México',
  tagline: 'Recetas económicas, cocina de diario y organización para tu casa',
  locale: 'es-MX',
  timezone: 'America/Mexico_City',
  currency: 'MXN',
  contactEmail: env.PUBLIC_CONTACT_EMAIL || '',
  ga4: env.PUBLIC_GA4_ID || '',
  searchConsoleToken: env.PUBLIC_SEARCH_CONSOLE_TOKEN || '',
  ads: {
    // Anuncios apagados salvo que se active de forma explícita.
    enabled: flag(env.PUBLIC_ADS_ENABLED) && !!env.PUBLIC_ADSENSE_CLIENT,
    client: env.PUBLIC_ADSENSE_CLIENT || '',
    autoAds: flag(env.PUBLIC_ADSENSE_AUTO_ADS),
    slots: {
      top: env.PUBLIC_ADSENSE_SLOT_TOP || '',
      inarticle: env.PUBLIC_ADSENSE_SLOT_INARTICLE || '',
      end: env.PUBLIC_ADSENSE_SLOT_END || '',
      sidebar: env.PUBLIC_ADSENSE_SLOT_SIDEBAR || '',
    },
  },
};

export type Category = { slug: string; name: string; description: string; emoji: string; color: string };
export const categories: Category[] = categoriesJson as Category[];
export const getCategory = (slug: string) => categories.find((c) => c.slug === slug);

export const formatDate = (d: Date) =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'America/Mexico_City' }).format(d);
