import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const articulos = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/articulos' }),
  schema: z.object({
    title: z.string().min(10).max(110),
    description: z.string().min(50).max(200),
    category: z.string(),
    published: z.coerce.date(),
    updated: z.coerce.date().optional(),
    author: z.string().default('Equipo editorial de GuíaPráctica México'),
    // draft → approved (revisado por una persona) → published (visible en el sitio)
    status: z.enum(['draft', 'approved', 'published']).default('draft'),
    tags: z.array(z.string()).default([]),
    faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
    sources: z.array(z.object({ title: z.string(), url: z.string().url().optional(), note: z.string().optional() })).default([]),
    related: z.array(z.string()).default([]),
    seo: z.object({ title: z.string().max(70).optional(), description: z.string().max(200).optional() }).optional(),
    image: z.object({ src: z.string(), alt: z.string(), license: z.string(), source: z.string() }).optional(),
    reviewedBy: z.string().optional(),
  }),
});

export const collections = { articulos };
