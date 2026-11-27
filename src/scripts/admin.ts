import { marked } from 'marked';
import DOMPurify from 'dompurify';
import YAML from 'yaml';

const app = document.getElementById('app')!;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);

async function api(method: string, path: string, body?: unknown) {
  const r = await fetch(`/api/admin/${path}`, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'gp-admin' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status, details: j.details as string[] | undefined });
  return j;
}
function msg(text: string, kind: 'ok' | 'err' = 'ok', details?: string[]) {
  const el = $('msg'); if (!el) return;
  el.className = `rounded-lg p-3 mb-4 text-sm ${kind === 'ok' ? 'bg-green-100 text-green-900' : 'bg-red-100 text-red-900'}`;
  el.innerHTML = esc(text) + (details?.length ? `<ul class="list-disc ml-5 mt-1">${details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : '');
  el.scrollIntoView({ block: 'nearest' });
}
const guard = async (fn: () => Promise<void>) => { try { await fn(); } catch (e: any) { if (e.status === 401) return renderLogin(); msg(e.message, 'err', e.details); } };

// ---------- Login ----------
function renderLogin(note = '') {
  app.innerHTML = `<div class="max-w-sm mx-auto mt-24 card p-6"><h1 class="font-serif text-2xl mb-1 text-chile-osc">Panel de GuíaPráctica</h1><p class="text-sm text-stone-600 mb-4">Acceso restringido.</p>
    ${note ? `<p class="text-sm bg-amber-100 p-2 rounded mb-3">${esc(note)}</p>` : ''}
    <form id="lf" class="space-y-3"><div><label class="label" for="pw">Contraseña</label><input id="pw" type="password" autocomplete="current-password" class="field" required maxlength="200" /></div>
    <button class="btn btn-primary w-full">Entrar</button><p id="lerr" class="text-sm text-red-700" role="alert"></p></form></div>`;
  $('lf').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('POST', 'login', { password: ($('pw') as HTMLInputElement).value }); await start(); }
    catch (err: any) { $('lerr').textContent = err.message; }
  });
}

// ---------- Estructura ----------
let categories: { slug: string; name: string }[] = [];
let tab: 'articulos' | 'categorias' | 'imagenes' | 'ia' = 'articulos';
let me = { ai: false, github: false };

async function start() {
  try { me = await api('GET', 'me'); } catch (e: any) { return renderLogin(e.status === 503 ? e.message : ''); }
  categories = (await api('GET', 'categories')).categories;
  renderShell();
}
function renderShell() {
  const tabs: [typeof tab, string][] = [['articulos', 'Artículos'], ['categorias', 'Categorías'], ['imagenes', 'Imágenes'], ['ia', 'Asistente IA']];
  app.innerHTML = `<header class="flex flex-wrap items-center gap-2 mb-4"><h1 class="font-serif text-2xl text-chile-osc mr-4">Panel</h1>
    ${tabs.map(([k, l]) => `<button data-tab="${k}" class="btn ${tab === k ? 'btn-primary' : 'btn-ghost'} !py-1.5">${l}</button>`).join('')}
    <a class="btn btn-ghost !py-1.5 ml-auto" href="/" target="_blank" rel="noopener">Ver sitio</a><button id="out" class="btn btn-ghost !py-1.5">Salir</button></header>
    <div id="msg" class="hidden"></div><div id="view"></div>`;
  app.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab as typeof tab; renderShell(); }));
  $('out').addEventListener('click', async () => { await api('POST', 'logout').catch(() => {}); renderLogin(); });
  ({ articulos: viewArticles, categorias: viewCategories, imagenes: viewImages, ia: viewAI })[tab]();
}

// ---------- Artículos ----------
const STATUS: Record<string, string> = { draft: 'Borrador', approved: 'Aprobado', published: 'Publicado' };
function viewArticles() {
  $('view').innerHTML = `<div class="flex justify-between items-center mb-3"><h2 class="font-serif text-xl">Artículos</h2><button id="new" class="btn btn-primary !py-1.5">+ Nuevo artículo</button></div><div id="list" class="card overflow-x-auto"><p class="p-4">Cargando…</p></div><div id="editor"></div>`;
  $('new').addEventListener('click', () => openEditor(null));
  guard(async () => {
    const { articles } = await api('GET', 'articles');
    $('list').innerHTML = `<table class="w-full text-sm"><thead><tr class="text-left bg-arena"><th class="p-2">Título</th><th class="p-2">Estado</th><th class="p-2">Categoría</th><th class="p-2">Fecha</th><th></th></tr></thead><tbody>` +
      articles.map((a: any) => `<tr class="border-t"><td class="p-2">${esc(a.title)}<div class="text-xs text-stone-500">${esc(a.slug)}</div></td><td class="p-2">${esc(STATUS[a.status] ?? a.status)}</td><td class="p-2">${esc(a.category)}</td><td class="p-2">${esc(a.updated)}</td><td class="p-2"><button class="btn btn-ghost !py-1" data-edit="${esc(a.slug)}">Editar</button></td></tr>`).join('') + '</tbody></table>';
    $('list').querySelectorAll<HTMLElement>('[data-edit]').forEach((b) => b.addEventListener('click', () => openEditor(b.dataset.edit!)));
  });
}
const faqToText = (f: any[] = []) => f.map((x) => `${x.q} ||| ${x.a}`).join('\n');
const srcToText = (s: any[] = []) => s.map((x) => [x.title, x.url ?? '', x.note ?? ''].join(' ||| ').replace(/( \|\|\| )+$/, '')).join('\n');
const textToFaq = (t: string) => t.split('\n').map((l) => l.split('|||').map((x) => x.trim())).filter((p) => p[0] && p[1]).map((p) => ({ q: p[0], a: p[1] }));
const textToSrc = (t: string) => t.split('\n').map((l) => l.split('|||').map((x) => x.trim())).filter((p) => p[0]).map((p) => ({ title: p[0], ...(p[1] ? { url: p[1] } : {}), ...(p[2] ? { note: p[2] } : {}) }));
const csv = (t: string) => t.split(',').map((x) => x.trim()).filter(Boolean);

let current: { slug: string | null; sha?: string; status: string } = { slug: null, status: 'draft' };

async function openEditor(slug: string | null, preset?: { data: any; body: string }) {
  await guard(async () => {
    let data: any = preset?.data ?? { published: new Date().toISOString().slice(0, 10), category: categories[0]?.slug }, body = preset?.body ?? '', sha: string | undefined;
    if (slug && !preset) { const r = await api('GET', `articles/${slug}`); data = r.data; body = r.body; sha = r.sha; }
    current = { slug, sha, status: data.status ?? 'draft' };
    const ed = $('editor'); const isNew = !slug;
    ed.innerHTML = `<div class="card p-4 mt-6"><div class="flex flex-wrap items-center gap-2 mb-3"><h2 class="font-serif text-xl">${isNew ? 'Nuevo artículo' : 'Editar'}</h2><span class="text-xs px-2 py-1 rounded bg-arena">${esc(STATUS[current.status])}</span></div>
      <div class="grid md:grid-cols-2 gap-3">
        <div><label class="label" for="e-slug">Slug (URL)</label><input id="e-slug" class="field" value="${esc(slug ?? slugify(data.title ?? ''))}" ${isNew ? '' : 'disabled'} maxlength="80" /></div>
        <div><label class="label" for="e-cat">Categoría</label><select id="e-cat" class="field">${categories.map((c) => `<option value="${esc(c.slug)}" ${c.slug === data.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="md:col-span-2"><label class="label" for="e-title">Título</label><input id="e-title" class="field" value="${esc(data.title)}" maxlength="110" /></div>
        <div class="md:col-span-2"><label class="label" for="e-desc">Descripción / introducción (50–200 caracteres)</label><textarea id="e-desc" class="field" rows="2" maxlength="200">${esc(data.description)}</textarea></div>
        <div><label class="label" for="e-author">Autor</label><input id="e-author" class="field" value="${esc(data.author ?? '')}" placeholder="Equipo editorial de GuíaPráctica México" maxlength="80" /></div>
        <div><label class="label" for="e-pub">Fecha de publicación</label><input id="e-pub" type="date" class="field" value="${esc(String(data.published ?? '').slice(0, 10))}" /></div>
        <div><label class="label" for="e-tags">Etiquetas (separadas por coma)</label><input id="e-tags" class="field" value="${esc((data.tags ?? []).join(', '))}" /></div>
        <div><label class="label" for="e-rel">Artículos relacionados (slugs, coma)</label><input id="e-rel" class="field" value="${esc((data.related ?? []).join(', '))}" /></div>
        <div><label class="label" for="e-seot">SEO: título (máx. 70)</label><input id="e-seot" class="field" value="${esc(data.seo?.title ?? '')}" maxlength="70" /></div>
        <div><label class="label" for="e-seod">SEO: descripción (máx. 200)</label><input id="e-seod" class="field" value="${esc(data.seo?.description ?? '')}" maxlength="200" /></div>
        <div class="md:col-span-2"><label class="label" for="e-body">Contenido (Markdown, sin el título)</label><textarea id="e-body" class="field font-mono text-sm" rows="16">${esc(body)}</textarea></div>
        <div class="md:col-span-2"><label class="label" for="e-faq">Preguntas frecuentes (una por línea: <code>Pregunta ||| Respuesta</code>)</label><textarea id="e-faq" class="field text-sm" rows="4">${esc(faqToText(data.faq))}</textarea></div>
        <div class="md:col-span-2"><label class="label" for="e-src">Fuentes a revisar (una por línea: <code>Título ||| URL ||| nota</code>). Las que digan «POR VERIFICAR» bloquean la publicación.</label><textarea id="e-src" class="field text-sm" rows="3">${esc(srcToText(data.sources))}</textarea></div>
        <fieldset class="md:col-span-2 border rounded-lg p-3"><legend class="label px-1">Imagen propia (opcional; súbela primero en la pestaña Imágenes)</legend><div class="grid md:grid-cols-2 gap-2">
          <input id="i-src" class="field" placeholder="/uploads/mi-foto.jpg" value="${esc(data.image?.src ?? '')}" /><input id="i-alt" class="field" placeholder="Texto alternativo" value="${esc(data.image?.alt ?? '')}" />
          <input id="i-lic" class="field" placeholder="Licencia (ej. Foto propia)" value="${esc(data.image?.license ?? '')}" /><input id="i-srcdesc" class="field" placeholder="Origen / autor" value="${esc(data.image?.source ?? '')}" /></div></fieldset>
        <div class="md:col-span-2"><label class="label" for="e-rev">Revisado por (obligatorio para aprobar)</label><input id="e-rev" class="field" value="${esc(data.reviewedBy ?? '')}" maxlength="80" /></div>
      </div>
      <div class="flex flex-wrap gap-2 mt-4"><button id="b-save" class="btn btn-primary">💾 Guardar borrador</button><button id="b-prev" class="btn btn-ghost">👁 Previsualizar</button>
        ${me.ai ? '<button id="b-faq" class="btn btn-ghost">✨ Sugerir FAQ</button><button id="b-seo" class="btn btn-ghost">✨ SEO y enlaces</button>' : ''}
        ${current.status === 'draft' && !isNew ? '<button id="b-appr" class="btn btn-ghost">✅ Aprobar</button>' : ''}
        ${current.status === 'approved' ? '<button id="b-pub" class="btn btn-primary">🚀 Publicar</button><button id="b-back" class="btn btn-ghost">↩ Volver a borrador</button>' : ''}
        ${current.status === 'published' ? '<button id="b-back" class="btn btn-ghost">↩ Despublicar (a borrador)</button>' : ''}
        ${current.status === 'draft' && !isNew ? '<button id="b-del" class="btn btn-ghost !text-red-700">🗑 Eliminar borrador</button>' : ''}
        <button id="b-close" class="btn btn-ghost ml-auto">Cerrar</button></div>
      <div id="prev" class="prose-gp hidden mt-6 border-t pt-4"></div></div>`;
    ed.scrollIntoView({ behavior: 'smooth' });
    const val = (id: string) => ($(id) as HTMLInputElement).value;
    const collect = () => {
      const d: any = { title: val('e-title'), description: val('e-desc'), category: val('e-cat'), author: val('e-author'), published: val('e-pub'), tags: csv(val('e-tags')), related: csv(val('e-rel')),
        faq: textToFaq(val('e-faq')), sources: textToSrc(val('e-src')), seo: { title: val('e-seot'), description: val('e-seod') }, reviewedBy: val('e-rev') };
      if (val('i-src')) d.image = { src: val('i-src'), alt: val('i-alt'), license: val('i-lic'), source: val('i-srcdesc') };
      if (data.updated) d.updated = data.updated;
      return d;
    };
    const targetSlug = () => (isNew ? val('e-slug') : slug!);
    const save = async () => { const s = targetSlug(); const r = await api('PUT', `articles/${s}`, { data: collect(), body: val('e-body'), sha: current.sha }); return { s, r }; };
    $('b-save').addEventListener('click', () => guard(async () => { const { s } = await save(); msg('Borrador guardado en GitHub. Cloudflare reconstruirá el sitio si el artículo está publicado.'); await openEditor(s); }));
    $('b-prev').addEventListener('click', () => { const p = $('prev'); p.classList.toggle('hidden'); p.innerHTML = DOMPurify.sanitize(marked.parse(`# ${val('e-title')}\n\n${val('e-body')}`, { async: false }) as string); });
    $('b-close').addEventListener('click', () => { $('editor').innerHTML = ''; });
    const status = (to: string) => guard(async () => { const { s } = await save(); await api('POST', `articles/${s}/status`, { status: to, reviewedBy: val('e-rev') }); msg(`Estado cambiado a: ${STATUS[to]}.`); await openEditor(s); });
    document.getElementById('b-appr')?.addEventListener('click', () => status('approved'));
    document.getElementById('b-pub')?.addEventListener('click', () => { if (confirm('¿Publicar este artículo? Será visible en el sitio.')) status('published'); });
    document.getElementById('b-back')?.addEventListener('click', () => status('draft'));
    document.getElementById('b-del')?.addEventListener('click', () => { if (confirm('¿Eliminar este borrador? No se puede deshacer desde el panel.')) guard(async () => { await api('DELETE', `articles/${slug}`); msg('Borrador eliminado.'); viewArticles(); }); });
    document.getElementById('b-faq')?.addEventListener('click', () => guard(async () => { const r = await api('POST', 'ai', { action: 'faq', title: val('e-title'), body: val('e-body') }); ($('e-faq') as HTMLTextAreaElement).value = faqToText(r.result.faq); msg('FAQ sugeridas: revísalas antes de guardar.'); }));
    document.getElementById('b-seo')?.addEventListener('click', () => guard(async () => { const r = await api('POST', 'ai', { action: 'seo', title: val('e-title'), body: val('e-body') }); ($('e-seot') as HTMLInputElement).value = r.result.seo?.title ?? ''; ($('e-seod') as HTMLInputElement).value = r.result.seo?.description ?? ''; msg('SEO sugerido. Enlaces internos recomendados: ' + (r.result.enlaces_internos ?? []).map((l: any) => `/articulo/${l.slug} (${l.motivo})`).join(' · ')); }));
  });
}

// ---------- Categorías ----------
function viewCategories() {
  guard(async () => {
    const { categories: list, sha } = await api('GET', 'categories');
    $('view').innerHTML = `<div class="card p-4"><h2 class="font-serif text-xl mb-2">Categorías</h2><p class="text-sm text-stone-600 mb-3">Un renglón por categoría. No puedes quitar una que tenga artículos.</p><div id="rows" class="space-y-2"></div>
      <div class="flex gap-2 mt-3"><button id="add" class="btn btn-ghost">+ Añadir</button><button id="save" class="btn btn-primary">Guardar categorías</button></div></div>`;
    const rows = $('rows');
    const add = (c: any = {}) => { const d = document.createElement('div'); d.className = 'grid grid-cols-2 md:grid-cols-6 gap-2';
      d.innerHTML = ['slug', 'name', 'emoji', 'color'].map((k) => `<input class="field" data-k="${k}" placeholder="${k}" value="${esc(c[k])}" />`).join('') + `<input class="field md:col-span-1" data-k="description" placeholder="descripción" value="${esc(c.description)}" /><button type="button" class="btn btn-ghost">✕</button>`;
      d.querySelector('button')!.addEventListener('click', () => d.remove()); rows.appendChild(d); };
    list.forEach(add); $('add').addEventListener('click', () => add({ color: '#b91c1c' }));
    $('save').addEventListener('click', () => guard(async () => {
      const cats = [...rows.children].map((r) => Object.fromEntries([...r.querySelectorAll<HTMLInputElement>('[data-k]')].map((i) => [i.dataset.k, i.value])));
      await api('PUT', 'categories', { categories: cats, sha }); categories = cats as any; msg('Categorías guardadas.'); viewCategories();
    }));
  });
}

// ---------- Imágenes ----------
function viewImages() {
  $('view').innerHTML = `<div class="card p-4 max-w-xl"><h2 class="font-serif text-xl mb-1">Subir imagen</h2><p class="text-sm text-stone-600 mb-3">Solo fotos propias, imágenes que hayas generado originalmente o con licencia comercial compatible. Debes registrar la procedencia. Máx. 2 MB (PNG, JPG o WebP).</p>
    <form id="imf" class="space-y-2"><input id="im-file" type="file" accept="image/png,image/jpeg,image/webp" class="field" required />
    <input id="im-name" class="field" placeholder="nombre-del-archivo.jpg" required /><input id="im-author" class="field" placeholder="Autor (quién hizo la imagen)" required />
    <input id="im-lic" class="field" placeholder="Licencia (ej. Foto propia, CC0, CC BY 4.0)" required /><input id="im-src" class="field" placeholder="Origen (ej. Tomada por mí el 20/11/2026)" required /><input id="im-url" class="field" placeholder="URL de la fuente (si aplica)" />
    <button class="btn btn-primary">Subir y registrar</button></form></div>`;
  $('im-file').addEventListener('change', () => { const f = ($('im-file') as HTMLInputElement).files?.[0]; if (f && !($('im-name') as HTMLInputElement).value) ($('im-name') as HTMLInputElement).value = slugify(f.name.replace(/\.[^.]+$/, '')) + '.' + (f.name.split('.').pop() ?? 'jpg').toLowerCase().replace('jpeg', 'jpg'); });
  $('imf').addEventListener('submit', (e) => { e.preventDefault(); guard(async () => {
    const f = ($('im-file') as HTMLInputElement).files![0]; if (f.size > 2_000_000) throw new Error('La imagen pesa más de 2 MB.');
    const buf = new Uint8Array(await f.arrayBuffer()); let s = ''; buf.forEach((b) => (s += String.fromCharCode(b)));
    const v = (id: string) => ($(id) as HTMLInputElement).value;
    const r = await api('POST', 'images', { filename: v('im-name'), base64: btoa(s), author: v('im-author'), license: v('im-lic'), source: v('im-src'), url: v('im-url') });
    msg(`Imagen subida: ${r.path} (úsala en el campo «Imagen propia» del artículo).`);
  }); });
}

// ---------- IA ----------
function viewAI() {
  $('view').innerHTML = `<div class="card p-4"><h2 class="font-serif text-xl mb-1">Asistente de borradores con IA</h2>
    <p class="text-sm bg-amber-50 border border-amber-200 rounded p-2 mb-3">La IA solo crea <strong>borradores</strong>. Debes revisar el texto, verificar toda fuente y aprobar antes de publicar. ${me.ai ? '' : '<strong>No está configurada (falta ANTHROPIC_API_KEY en el servidor).</strong>'}</p>
    <div class="grid md:grid-cols-2 gap-3"><div class="md:col-span-2"><label class="label" for="ai-topic">Tema</label><input id="ai-topic" class="field" maxlength="300" placeholder="Ej. cómo planear la cena de Año Nuevo" /></div>
    <div><label class="label" for="ai-cat">Categoría</label><select id="ai-cat" class="field">${categories.map((c) => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`).join('')}</select></div>
    <div><label class="label" for="ai-notes">Notas para la IA (opcional)</label><input id="ai-notes" class="field" maxlength="1000" /></div></div>
    <div class="flex flex-wrap gap-2 mt-3"><button id="ai-titles" class="btn btn-ghost" ${me.ai ? '' : 'disabled'}>Proponer títulos</button><button id="ai-outline" class="btn btn-ghost" ${me.ai ? '' : 'disabled'}>Crear estructura</button><button id="ai-draft" class="btn btn-primary" ${me.ai ? '' : 'disabled'}>Generar borrador</button></div>
    <div id="ai-out" class="mt-4 text-sm"></div></div>`;
  const input = () => ({ topic: ($('ai-topic') as HTMLInputElement).value, category: ($('ai-cat') as HTMLSelectElement).value, notes: ($('ai-notes') as HTMLInputElement).value });
  const run = (action: string, render: (r: any) => void) => guard(async () => { $('ai-out').textContent = 'Generando…'; const r = await api('POST', 'ai', { action, ...input() }); render(r.result); });
  $('ai-titles').addEventListener('click', () => run('titles', (r) => { $('ai-out').innerHTML = `<ol class="list-decimal ml-5">${(r.titles ?? []).map((t: string) => `<li>${esc(t)}</li>`).join('')}</ol>`; }));
  $('ai-outline').addEventListener('click', () => run('outline', (r) => { $('ai-out').innerHTML = (r.outline ?? []).map((o: any) => `<p class="font-semibold mt-2">${esc(o.h2)}</p><ul class="list-disc ml-5">${(o.puntos ?? []).map((p: string) => `<li>${esc(p)}</li>`).join('')}</ul>`).join(''); }));
  $('ai-draft').addEventListener('click', () => run('draft', (r) => {
    $('ai-out').innerHTML = `<p class="mb-2">Borrador listo. Se abrirá en el editor <strong>sin guardar</strong>; revísalo y guárdalo como borrador.</p><button id="ai-open" class="btn btn-primary">Abrir en el editor</button>`;
    $('ai-open').addEventListener('click', () => {
      tab = 'articulos'; renderShell();
      const data = { title: r.title, description: r.description, category: input().category, published: new Date().toISOString().slice(0, 10), faq: r.faq ?? [], seo: r.seo ?? {},
        sources: (r.fuentes_por_verificar ?? []).map((f: any) => ({ title: `POR VERIFICAR: ${f.title}`, note: f.motivo })) };
      openEditor(null, { data, body: r.body_markdown ?? '' });
    });
  }));
}

void YAML; // reservado para importar artículos existentes con frontmatter YAML
start();
