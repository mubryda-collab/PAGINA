import { createSession, verifySession, safeEqual, getCookie } from './auth';
import { github, GhError, type Fetch } from './github';
import { callClaude, buildPrompt, type AiAction, type AiEnv } from './ai';
import { parseArticle, serializeArticle, sanitizeArticle, validateArticle, publishBlockers, validateCategories, isSlug, imageKind, todayMx, type Status } from './validate';

export interface Env extends AiEnv { ADMIN_PASSWORD?: string; SESSION_SECRET?: string; GITHUB_TOKEN?: string; GITHUB_REPO?: string; GITHUB_BRANCH?: string }

const DIR = 'src/content/articulos';
const COOKIE = 'gp_admin';
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
const fail = (status: number, error: string) => json({ error }, status);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function handle(request: Request, env: Env, f: Fetch = fetch): Promise<Response> {
  try { return await route(request, env, f); }
  catch (e: any) { return fail(e instanceof GhError ? e.status : e?.status ?? 500, e instanceof GhError || e?.status ? e.message : 'Error interno del servidor.'); }
}

async function route(request: Request, env: Env, f: Fetch): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/admin\/?/, '').replace(/\/$/, '');
  const parts = path ? path.split('/') : [];
  const method = request.method;

  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return fail(503, 'Panel no configurado: define ADMIN_PASSWORD y SESSION_SECRET (32+ caracteres).');

  // Protección CSRF: SameSite=Strict + cabecera personalizada + comprobación de Origin en métodos que modifican.
  if (method !== 'GET') {
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return fail(403, 'Origen no permitido.');
    if (request.headers.get('X-Requested-With') !== 'gp-admin') return fail(403, 'Falta cabecera de seguridad.');
  }

  if (parts[0] === 'login' && method === 'POST') {
    const body: any = await request.json().catch(() => ({}));
    const ok = typeof body.password === 'string' && body.password.length <= 200 && (await safeEqual(env.SESSION_SECRET, body.password, env.ADMIN_PASSWORD));
    if (!ok) { await sleep(600); return fail(401, 'Contraseña incorrecta.'); }
    const token = await createSession(env.SESSION_SECRET);
    return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${8 * 3600}` });
  }
  if (parts[0] === 'logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0` });

  if (!(await verifySession(env.SESSION_SECRET, getCookie(request.headers.get('Cookie'), COOKIE)))) return fail(401, 'No autorizado.');
  if (parts[0] === 'me') return json({ ok: true, ai: !!env.ANTHROPIC_API_KEY, github: !!env.GITHUB_TOKEN });

  const gh = github(env, f);
  const categorySlugs = async () => JSON.parse((await gh.get('src/data/categories.json'))?.text ?? '[]').map((c: any) => c.slug as string);

  async function loadAll() {
    const files = (await gh.list(DIR)).filter((x) => x.name.endsWith('.md')).slice(0, 200);
    return Promise.all(files.map(async (x) => {
      const file = await gh.get(x.path); const slug = x.name.replace(/\.md$/, '');
      try { const { data } = parseArticle(file!.text); return { slug, sha: file!.sha, title: data.title, status: data.status ?? 'draft', category: data.category, updated: data.updated ?? data.published }; }
      catch { return { slug, sha: file!.sha, title: '(frontmatter inválido)', status: 'draft', category: '', updated: '' }; }
    }));
  }

  if (parts[0] === 'articles') {
    if (parts.length === 1 && method === 'GET') return json({ articles: (await loadAll()).sort((a, b) => String(b.updated).localeCompare(String(a.updated))) });
    const slug = parts[1];
    if (!isSlug(slug)) return fail(400, 'Slug inválido (solo minúsculas, números y guiones).');
    const file = `${DIR}/${slug}.md`;

    if (parts.length === 2 && method === 'GET') {
      const cur = await gh.get(file); if (!cur) return fail(404, 'No existe.');
      const { data, body } = parseArticle(cur.text); return json({ data, body, sha: cur.sha });
    }
    if (parts.length === 2 && method === 'PUT') {
      const b: any = await request.json().catch(() => null); if (!b) return fail(400, 'JSON inválido.');
      const cur = await gh.get(file);
      if (cur && b.sha !== cur.sha) return fail(409, 'El artículo cambió o ya existe. Recárgalo antes de guardar.');
      const prev = cur ? parseArticle(cur.text).data : null;
      // El estado NO lo decide el cliente: se conserva el actual o es "draft" si es nuevo.
      const status: Status = (prev?.status as Status) ?? 'draft';
      const data = sanitizeArticle(b.data, status);
      if (cur && status !== 'draft') data.updated = todayMx();
      const bodyText = typeof b.body === 'string' ? b.body.slice(0, 60000) : '';
      const errs = validateArticle(data, bodyText, await categorySlugs());
      if (errs.length) return json({ error: 'Revisa los datos.', details: errs }, 422);
      const sha = await gh.put(file, serializeArticle(data as any, bodyText), `admin: ${cur ? 'actualizar' : 'crear'} ${slug}`, cur?.sha);
      return json({ ok: true, sha, status });
    }
    if (parts.length === 2 && method === 'DELETE') {
      const cur = await gh.get(file); if (!cur) return fail(404, 'No existe.');
      if ((parseArticle(cur.text).data.status ?? 'draft') !== 'draft') return fail(403, 'Solo se pueden eliminar borradores. Regresa el artículo a borrador primero.');
      await gh.del(file, cur.sha, `admin: eliminar borrador ${slug}`); return json({ ok: true });
    }
    if (parts.length === 3 && parts[2] === 'status' && method === 'POST') {
      const b: any = await request.json().catch(() => ({}));
      const cur = await gh.get(file); if (!cur) return fail(404, 'No existe.');
      const { data, body } = parseArticle(cur.text); const from: Status = data.status ?? 'draft'; const to = b.status as Status;
      const allowed: Record<Status, Status[]> = { draft: ['approved'], approved: ['published', 'draft'], published: ['draft'] };
      if (!allowed[from]?.includes(to)) return fail(400, `Transición no permitida: ${from} → ${to}.`);
      if (to === 'approved') {
        const who = typeof b.reviewedBy === 'string' ? b.reviewedBy.trim().slice(0, 80) : '';
        if (!who) return fail(422, 'Indica quién revisa y aprueba el artículo.');
        data.reviewedBy = who;
      }
      if (to === 'published') {
        const errs = [...publishBlockers(data), ...validateArticle(sanitizeArticle(data, 'approved'), body, await categorySlugs())];
        if (errs.length) return json({ error: 'No se puede publicar todavía.', details: errs }, 422);
        data.updated = todayMx();
      }
      data.status = to;
      const sha = await gh.put(file, serializeArticle(data, body), `admin: ${slug} → ${to}`, cur.sha);
      return json({ ok: true, sha, status: to });
    }
  }

  if (parts[0] === 'categories') {
    if (method === 'GET') { const c = await gh.get('src/data/categories.json'); return json({ categories: JSON.parse(c?.text ?? '[]'), sha: c?.sha }); }
    if (method === 'PUT') {
      const b: any = await request.json().catch(() => ({})); const v = validateCategories(b.categories);
      if (!v.ok) return fail(422, v.error);
      const used = new Set((await loadAll()).map((a) => a.category));
      const missing = [...used].filter((c) => c && !v.value.some((x) => x.slug === c));
      if (missing.length) return fail(422, `Hay artículos que usan categorías que quitaste: ${missing.join(', ')}.`);
      const sha = await gh.put('src/data/categories.json', JSON.stringify(v.value, null, 2) + '\n', 'admin: actualizar categorías', b.sha);
      return json({ ok: true, sha });
    }
  }

  if (parts[0] === 'images' && method === 'POST') {
    const b: any = await request.json().catch(() => ({}));
    const name = String(b.filename ?? '');
    if (!/^[a-z0-9][a-z0-9-]{0,60}\.(png|jpe?g|webp)$/.test(name)) return fail(422, 'Nombre de archivo inválido (minúsculas, números y guiones; .png .jpg .webp).');
    const author = String(b.author ?? '').trim(), license = String(b.license ?? '').trim(), source = String(b.source ?? '').trim();
    if (!author || !license || !source) return fail(422, 'Registra autor, licencia y origen de la imagen (derechos de autor).');
    if (typeof b.base64 !== 'string' || b.base64.length > 2_800_000 || !/^[A-Za-z0-9+/=]+$/.test(b.base64)) return fail(422, 'Imagen inválida o mayor a 2 MB.');
    const bytes = Uint8Array.from(atob(b.base64), (c) => c.charCodeAt(0));
    if (!imageKind(bytes)) return fail(422, 'El archivo no es una imagen PNG, JPG o WebP válida.');
    const target = `public/uploads/${name}`;
    const exists = await gh.get(target); if (exists) return fail(409, 'Ya existe una imagen con ese nombre.');
    await gh.put(target, b.base64, `admin: subir imagen ${name}`, undefined, true);
    const prov = await gh.get('src/data/provenance.json'); const pj = JSON.parse(prov?.text ?? '{"recursos":[]}');
    pj.recursos.push({ recurso: `/uploads/${name}`, origen: source.slice(0, 300), autor: author.slice(0, 120), licencia: license.slice(0, 200), url_fuente: /^https?:\/\//.test(String(b.url ?? '')) ? String(b.url).slice(0, 500) : null, registrado: todayMx() });
    await gh.put('src/data/provenance.json', JSON.stringify(pj, null, 2) + '\n', `admin: procedencia de ${name}`, prov?.sha);
    return json({ ok: true, path: `/uploads/${name}` });
  }

  if (parts[0] === 'ai' && method === 'POST') {
    const b: any = await request.json().catch(() => ({}));
    const action = b.action as AiAction;
    if (!['titles', 'outline', 'draft', 'faq', 'seo'].includes(action)) return fail(400, 'Acción de IA inválida.');
    const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
    const existing = (await loadAll()).map((a) => ({ slug: a.slug, title: String(a.title) }));
    const result = await callClaude(env, buildPrompt(action, { topic: clip(b.topic, 300), category: clip(b.category, 60), notes: clip(b.notes, 1000), body: clip(b.body, 8000), title: clip(b.title, 200), existing }), f);
    return json({ ok: true, result, aviso: 'Es solo un borrador: revísalo, verifica las fuentes y apruébalo antes de publicar.' });
  }

  return fail(404, 'Ruta no encontrada.');
}
