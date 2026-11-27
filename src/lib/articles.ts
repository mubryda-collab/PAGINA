import { getCollection, type CollectionEntry } from 'astro:content';
export type Article = CollectionEntry<'articulos'>;

/** Solo los artículos con status "published". Los borradores y aprobados no se publican. */
export async function getPublished(): Promise<Article[]> {
  const all = await getCollection('articulos', ({ data }) => data.status === 'published');
  return all.sort((a, b) => (b.data.updated ?? b.data.published).getTime() - (a.data.updated ?? a.data.published).getTime());
}

export function relatedFor(current: Article, all: Article[], max = 3): Article[] {
  const picked = current.data.related.map((id) => all.find((a) => a.id === id)).filter((a): a is Article => !!a && a.id !== current.id);
  const fill = all.filter((a) => a.id !== current.id && !picked.includes(a) && a.data.category === current.data.category);
  const rest = all.filter((a) => a.id !== current.id && !picked.includes(a) && !fill.includes(a));
  return [...picked, ...fill, ...rest].slice(0, max);
}
