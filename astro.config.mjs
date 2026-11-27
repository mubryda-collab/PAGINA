import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// SITE_URL: dominio final. Mientras no tengas dominio propio usa la URL de Cloudflare Pages.
const site = process.env.SITE_URL || 'https://guiapractica.example';

export default defineConfig({
  site,
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file' },
  integrations: [
    sitemap({ filter: (page) => !page.includes('/admin') && !page.includes('/gracias') }),
  ],
  vite: { plugins: [tailwindcss()] },
});
