import { describe, it, expect, beforeEach } from 'vitest';
import { handle, type Env } from '../src/server/handler';
import { createSession, verifySession } from '../src/server/auth';
import { sanitizeArticle, serializeArticle, parseArticle } from '../src/server/validate';
import { extractJson } from '../src/server/ai';

const env: Env = { ADMIN_PASSWORD: 'una-contrasena-larga-de-prueba', SESSION_SECRET: 'x'.repeat(40), GITHUB_TOKEN: 't', GITHUB_REPO: 'o/r', ANTHROPIC_API_KEY: 'k' };

// GitHub falso en memoria
let files: Map<string, { text: string; sha: number }>;
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const fakeFetch: typeof fetch = async (input: any, init: any = {}) => {
  const url = String(input);
  if (url.startsWith('https://api.anthropic.com')) return new Response(JSON.stringify({ content: [{ type: 'text', text: '```json\n{"titles":["Uno","Dos"]}\n```' }] }), { status: 200 });
  const path = decodeURIComponent(url.replace('https://api.github.com/repos/o/r/contents/', '').split('?')[0]);
  const m = init.method ?? 'GET';
  if (m === 'GET') {
    const dir = [...files.keys()].filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/'));
    if (files.has(path)) return new Response(JSON.stringify({ content: b64(files.get(path)!.text), sha: String(files.get(path)!.sha) }), { status: 200 });
    if (dir.length) return new Response(JSON.stringify(dir.map((k) => ({ type: 'file', name: k.split('/').pop(), path: k, sha: String(files.get(k)!.sha) }))), { status: 200 });
    return new Response('{}', { status: 404 });
  }
  const body = JSON.parse(init.body);
  if (m === 'PUT') {
    const cur = files.get(path);
    if (cur && String(cur.sha) !== body.sha) return new Response('{}', { status: 409 });
    if (!cur && body.sha) return new Response('{}', { status: 422 });
    const text = path.startsWith('public/uploads/') ? body.content : Buffer.from(body.content, 'base64').toString('utf8');
    const sha = (cur?.sha ?? 0) + 1; files.set(path, { text, sha });
    return new Response(JSON.stringify({ content: { sha: String(sha) } }), { status: 200 });
  }
  if (m === 'DELETE') { files.delete(path); return new Response('{}', { status: 200 }); }
  return new Response('{}', { status: 400 });
};

const call = (method: string, path: string, opts: { body?: any; cookie?: string; headers?: Record<string, string> } = {}) =>
  handle(new Request(`https://x.test/api/admin/${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'gp-admin', ...(opts.cookie ? { Cookie: `gp_admin=${opts.cookie}` } : {}), ...opts.headers }, body: opts.body ? JSON.stringify(opts.body) : undefined }), env, fakeFetch);

const articleInput = { title: 'Un artículo de prueba completo', description: 'Descripción de prueba suficientemente larga para pasar la validación del sitio web.', category: 'postres', published: '2026-11-26', tags: ['a'] };
const body = 'Texto de prueba. '.repeat(30);
let cookie = '';

beforeEach(async () => {
  files = new Map([['src/data/categories.json', { text: JSON.stringify([{ slug: 'postres', name: 'Postres', description: 'd', emoji: '🍮', color: '#be185d' }]), sha: 1 }], ['src/data/provenance.json', { text: '{"recursos":[]}', sha: 1 }]]);
  cookie = await createSession(env.SESSION_SECRET!);
});

describe('auth', () => {
  it('sesión válida, alterada y caducada', async () => {
    const t = await createSession('s'.repeat(40), 60, 1_000_000);
    expect(await verifySession('s'.repeat(40), t, 1_000_000 + 1000)).toBe(true);
    expect(await verifySession('s'.repeat(40), t.slice(0, -2) + 'AA', 1_000_000)).toBe(false);
    expect(await verifySession('s'.repeat(40), t, 1_000_000 + 120_000)).toBe(false);
    expect(await verifySession('otra'.repeat(10), t, 1_000_000)).toBe(false);
  });
  it('sin sesión nada funciona', async () => { expect((await call('GET', 'articles')).status).toBe(401); });
  it('rechaza peticiones sin cabecera CSRF o con otro origen', async () => {
    const r = await handle(new Request('https://x.test/api/admin/login', { method: 'POST', body: '{}' }), env, fakeFetch);
    expect(r.status).toBe(403);
    expect((await call('POST', 'login', { body: {}, headers: { Origin: 'https://evil.test' } })).status).toBe(403);
  });
  it('login correcto emite cookie HttpOnly/Secure/SameSite=Strict', async () => {
    const r = await call('POST', 'login', { body: { password: env.ADMIN_PASSWORD } });
    expect(r.status).toBe(200);
    const c = r.headers.get('Set-Cookie')!; expect(c).toMatch(/HttpOnly/); expect(c).toMatch(/Secure/); expect(c).toMatch(/SameSite=Strict/);
  });
  it('login incorrecto = 401', async () => { expect((await call('POST', 'login', { body: { password: 'mal' } })).status).toBe(401); }, 5000);
  it('sin configurar = 503', async () => {
    const r = await handle(new Request('https://x.test/api/admin/me'), {}, fakeFetch); expect(r.status).toBe(503);
  });
});

describe('artículos y flujo de aprobación', () => {
  it('crea borrador; el cliente no puede forzar status=published', async () => {
    const r = await call('PUT', 'articles/prueba-uno', { cookie, body: { data: { ...articleInput, status: 'published' }, body } });
    expect(r.status).toBe(200); expect((await r.json()).status).toBe('draft');
    expect(parseArticle(files.get('src/content/articulos/prueba-uno.md')!.text).data.status).toBe('draft');
  });
  it('valida datos y categoría', async () => {
    const r = await call('PUT', 'articles/prueba-dos', { cookie, body: { data: { ...articleInput, category: 'no-existe' }, body } });
    expect(r.status).toBe(422);
  });
  it('slug inválido', async () => { expect((await call('GET', 'articles/../../etc', { cookie })).status).toBeGreaterThanOrEqual(400); expect((await call('GET', 'articles/Mal_Slug', { cookie })).status).toBe(400); });
  it('draft → approved → published exige revisor y fuentes verificadas', async () => {
    await call('PUT', 'articles/flujo', { cookie, body: { data: { ...articleInput, sources: [{ title: 'POR VERIFICAR: dato' }] }, body } });
    expect((await call('POST', 'articles/flujo/status', { cookie, body: { status: 'published' } })).status).toBe(400); // no se salta la aprobación
    expect((await call('POST', 'articles/flujo/status', { cookie, body: { status: 'approved' } })).status).toBe(422); // falta revisor
    expect((await call('POST', 'articles/flujo/status', { cookie, body: { status: 'approved', reviewedBy: 'Ana' } })).status).toBe(200);
    const blocked = await call('POST', 'articles/flujo/status', { cookie, body: { status: 'published' } });
    expect(blocked.status).toBe(422); expect(JSON.stringify(await blocked.json())).toMatch(/sin verificar/i);
    const g = await (await call('GET', 'articles/flujo', { cookie })).json();
    await call('PUT', 'articles/flujo', { cookie, body: { data: { ...g.data, sources: [{ title: 'Nota', note: 'Verificado por Ana' }] }, body: g.body, sha: g.sha } });
    expect((await call('POST', 'articles/flujo/status', { cookie, body: { status: 'published' } })).status).toBe(200);
  });
  it('solo se eliminan borradores', async () => {
    await call('PUT', 'articles/borra', { cookie, body: { data: articleInput, body } });
    await call('POST', 'articles/borra/status', { cookie, body: { status: 'approved', reviewedBy: 'Ana' } });
    expect((await call('DELETE', 'articles/borra', { cookie })).status).toBe(403);
    await call('POST', 'articles/borra/status', { cookie, body: { status: 'draft' } });
    expect((await call('DELETE', 'articles/borra', { cookie })).status).toBe(200);
  });
  it('detecta conflicto de edición', async () => {
    await call('PUT', 'articles/conf', { cookie, body: { data: articleInput, body } });
    expect((await call('PUT', 'articles/conf', { cookie, body: { data: articleInput, body, sha: '999' } })).status).toBe(409);
  });
  it('lista artículos', async () => {
    await call('PUT', 'articles/lista', { cookie, body: { data: articleInput, body } });
    const j = await (await call('GET', 'articles', { cookie })).json(); expect(j.articles[0].slug).toBe('lista');
  });
});

describe('categorías, imágenes e IA', () => {
  it('no deja quitar categorías en uso', async () => {
    await call('PUT', 'articles/uso', { cookie, body: { data: articleInput, body } });
    const r = await call('PUT', 'categories', { cookie, body: { categories: [{ slug: 'otra', name: 'Otra', description: 'x', emoji: '🍲', color: '#112233' }], sha: '1' } });
    expect(r.status).toBe(422);
  });
  it('imagen exige licencia, valida firma y registra procedencia', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64');
    expect((await call('POST', 'images', { cookie, body: { filename: 'a.png', base64: png, author: 'Yo' } })).status).toBe(422);
    expect((await call('POST', 'images', { cookie, body: { filename: 'a.png', base64: Buffer.from('<script>').toString('base64'), author: 'Yo', license: 'Propia', source: 'Foto propia' } })).status).toBe(422);
    expect((await call('POST', 'images', { cookie, body: { filename: '../a.png', base64: png, author: 'Yo', license: 'Propia', source: 'Foto propia' } })).status).toBe(422);
    const ok = await call('POST', 'images', { cookie, body: { filename: 'a.png', base64: png, author: 'Yo', license: 'Propia', source: 'Foto propia' } });
    expect(ok.status).toBe(200);
    expect(JSON.parse(files.get('src/data/provenance.json')!.text).recursos).toHaveLength(1);
  });
  it('IA devuelve solo JSON y nunca publica', async () => {
    const r = await call('POST', 'ai', { cookie, body: { action: 'titles', topic: 'pozole' } });
    expect(r.status).toBe(200); expect((await r.json()).result.titles).toHaveLength(2);
    expect((await call('POST', 'ai', { cookie, body: { action: 'publicar' } })).status).toBe(400);
  });
  it('extractJson tolera bloques de código', () => { expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 }); expect(() => extractJson('nada')).toThrow(); });
});

describe('serialización segura', () => {
  it('frontmatter ida y vuelta con comillas y saltos de línea', () => {
    const d = sanitizeArticle({ ...articleInput, title: 'Título con "comillas" y\nsalto --- raro' }, 'draft');
    const back = parseArticle(serializeArticle(d as any, 'cuerpo'));
    expect(back.data.title).toBe(d.title); expect(back.data.status).toBe('draft');
  });
  it('descarta campos desconocidos', () => { expect((sanitizeArticle({ ...articleInput, evil: 'x', status: 'published' }, 'draft') as any).evil).toBeUndefined(); });
});
