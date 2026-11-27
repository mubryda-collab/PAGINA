import type { APIRoute } from 'astro';
import { getPublished } from '../lib/articles';
import { getCategory } from '../lib/site';
export const GET: APIRoute = async () => {
  const all = await getPublished();
  const data = all.map((a) => ({ id: a.id, title: a.data.title, description: a.data.description, category: getCategory(a.data.category)?.name ?? '', tags: a.data.tags, body: (a.body ?? '').replace(/[#*_>`|\[\]()-]/g, ' ').replace(/\s+/g, ' ').slice(0, 1500) }));
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
