import YAML from 'yaml';

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isSlug = (s: unknown): s is string => typeof s === 'string' && s.length >= 3 && s.length <= 80 && SLUG_RE.test(s);
export const STATUSES = ['draft', 'approved', 'published'] as const;
export type Status = (typeof STATUSES)[number];

export interface ArticleData {
  title: string; description: string; category: string; published: string; updated?: string; author?: string;
  status: Status; tags?: string[]; faq?: { q: string; a: string }[]; sources?: { title: string; url?: string; note?: string }[];
  related?: string[]; seo?: { title?: string; description?: string }; image?: { src: string; alt: string; license: string; source: string }; reviewedBy?: string;
}

export function parseArticle(raw: string): { data: Record<string, any>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (!m) throw new Error('El archivo no tiene frontmatter válido.');
  const data = YAML.parse(m[1]);
  if (!data || typeof data !== 'object') throw new Error('Frontmatter vacío.');
  return { data, body: m[2].replace(/^\n+/, '') };
}
/** El frontmatter se guarda como JSON (que es YAML válido): no hay inyección por comillas ni saltos de línea. */
export function serializeArticle(data: Record<string, unknown>, body: string) {
  return `---\n${JSON.stringify(data, null, 2)}\n---\n\n${body.trim()}\n`;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const strArr = (v: unknown, maxItems: number, maxLen: number) => (Array.isArray(v) ? v.map((x) => str(x, maxLen)).filter(Boolean).slice(0, maxItems) : []);
const httpUrl = (u: string) => { try { const p = new URL(u); return p.protocol === 'https:' || p.protocol === 'http:'; } catch { return false; } };

/** Solo pasan campos conocidos (lista blanca). El status lo decide el servidor, nunca el cliente. */
export function sanitizeArticle(input: any, status: Status): ArticleData {
  const out: ArticleData = {
    title: str(input?.title, 110), description: str(input?.description, 200), category: str(input?.category, 60),
    published: str(input?.published, 10), author: str(input?.author, 80) || 'Equipo editorial de GuíaPráctica México', status,
    tags: strArr(input?.tags, 12, 40),
    faq: (Array.isArray(input?.faq) ? input.faq : []).map((f: any) => ({ q: str(f?.q, 200), a: str(f?.a, 1200) })).filter((f: any) => f.q && f.a).slice(0, 12),
    sources: (Array.isArray(input?.sources) ? input.sources : []).map((s: any) => {
      const o: any = { title: str(s?.title, 200) }; const u = str(s?.url, 500); const n = str(s?.note, 400);
      if (u) o.url = u; if (n) o.note = n; return o;
    }).filter((s: any) => s.title).slice(0, 20),
    related: strArr(input?.related, 6, 80),
  };
  if (input?.updated) out.updated = str(input.updated, 10);
  if (input?.reviewedBy) out.reviewedBy = str(input.reviewedBy, 80);
  const st = str(input?.seo?.title, 70), sd = str(input?.seo?.description, 200);
  if (st || sd) out.seo = { ...(st && { title: st }), ...(sd && { description: sd }) };
  if (input?.image?.src) out.image = { src: str(input.image.src, 200), alt: str(input.image.alt, 200), license: str(input.image.license, 200), source: str(input.image.source, 300) };
  return out;
}

export function validateArticle(d: ArticleData, body: string, categorySlugs: string[]): string[] {
  const e: string[] = [];
  if (d.title.length < 10) e.push('El título debe tener al menos 10 caracteres.');
  if (d.description.length < 50) e.push('La descripción debe tener entre 50 y 200 caracteres.');
  if (!categorySlugs.includes(d.category)) e.push('Categoría no válida.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.published) || Number.isNaN(Date.parse(d.published))) e.push('Fecha de publicación inválida (usa AAAA-MM-DD).');
  if (d.updated && !/^\d{4}-\d{2}-\d{2}$/.test(d.updated)) e.push('Fecha de actualización inválida.');
  if (body.trim().length < 300) e.push('El cuerpo es demasiado corto (mínimo 300 caracteres).');
  for (const s of d.sources ?? []) if (s.url && !httpUrl(s.url)) e.push(`URL de fuente inválida: ${s.title}`);
  for (const r of d.related ?? []) if (!isSlug(r)) e.push(`Artículo relacionado inválido: ${r}`);
  if (d.image && (!d.image.license || !d.image.source || !d.image.alt)) e.push('Toda imagen necesita texto alternativo, licencia y fuente.');
  return e;
}

/** Requisitos extra para pasar a "published": revisión humana y fuentes revisadas. */
export function publishBlockers(d: Record<string, any>): string[] {
  const e: string[] = [];
  if (!str(d.reviewedBy, 80)) e.push('Falta indicar quién revisó el artículo (reviewedBy).');
  for (const s of d.sources ?? []) {
    const t = `${s?.title ?? ''} ${s?.note ?? ''}`;
    if (/POR VERIFICAR/i.test(t)) e.push(`Fuente sin verificar: ${s.title}`);
  }
  return e;
}

export function validateCategories(list: any): { ok: true; value: any[] } | { ok: false; error: string } {
  if (!Array.isArray(list) || list.length < 1 || list.length > 30) return { ok: false, error: 'Lista de categorías inválida.' };
  const seen = new Set<string>(); const value: any[] = [];
  for (const c of list) {
    const slug = str(c?.slug, 60), name = str(c?.name, 60), description = str(c?.description, 200), emoji = str(c?.emoji, 8), color = str(c?.color, 7);
    if (!isSlug(slug) || seen.has(slug)) return { ok: false, error: `Slug inválido o repetido: ${slug}` };
    if (!name || !description) return { ok: false, error: `Falta nombre o descripción en ${slug}` };
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { ok: false, error: `Color inválido en ${slug} (usa #RRGGBB)` };
    seen.add(slug); value.push({ slug, name, description, emoji, color });
  }
  return { ok: true, value };
}

export function imageKind(bytes: Uint8Array): 'png' | 'jpg' | 'webp' | null {
  if (bytes.length > 12 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'webp';
  return null;
}
export const todayMx = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
