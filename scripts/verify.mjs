// Control de calidad sobre el sitio ya compilado (dist/). Uso: npm run build && npm run verify
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';

const DIST = 'dist';
const errors = [], oks = [];
const ok = (m) => oks.push(m), bad = (m) => errors.push(m);
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(DIST);
const htmls = files.filter((f) => f.endsWith('.html'));

// 1. Enlaces internos
const exists = (href) => {
  let p = href.split('#')[0].split('?')[0]; if (!p || p === '/') return true;
  p = p.replace(/\/$/, '');
  return [p, p + '.html', p + '/index.html'].some((c) => existsSync(join(DIST, c)));
};
let broken = 0, links = 0;
for (const f of htmls) {
  const html = readFileSync(f, 'utf8');
  for (const m of html.matchAll(/(?:href|src)="(\/[^"#?][^"]*|\/)"/g)) { if (m[1].includes('${')) continue; links++; if (!exists(m[1])) { broken++; bad(`Enlace roto en ${f}: ${m[1]}`); } }
}
ok(`${links} enlaces internos revisados, ${broken} rotos`);

// 2. SEO técnico
const need = [['sitemap-index.xml'], ['robots.txt'], ['ads.txt'], ['search-index.json'], ['404.html']];
for (const [n] of need) existsSync(join(DIST, n)) ? ok(`Existe ${n}`) : bad(`Falta ${n}`);
const robots = readFileSync(join(DIST, 'robots.txt'), 'utf8');
/Disallow: \/admin/.test(robots) && /Sitemap:/.test(robots) ? ok('robots.txt bloquea /admin e indica sitemap') : bad('robots.txt incompleto');
const pages = htmls.filter((f) => !/admin|404|buscar/.test(f));
for (const f of pages) {
  const h = readFileSync(f, 'utf8');
  for (const [name, re] of [['title', /<title>[^<]{10,}/], ['description', /<meta name="description" content="[^"]{40,}/], ['canonical', /<link rel="canonical" href="https?:\/\//], ['og:title', /property="og:title"/], ['lang', /<html lang="es-MX"/]]) if (!re.test(h)) bad(`${f}: falta ${name}`);
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch { bad(`${f}: JSON-LD inválido`); } }
}
ok(`${pages.length} páginas con title/description/canonical/OG/lang`);
const sm = readFileSync(join(DIST, 'sitemap-0.xml'), 'utf8');
/admin/.test(sm) ? bad('El sitemap incluye /admin') : ok('El sitemap no incluye /admin');
const adminHtml = readFileSync(join(DIST, existsSync(join(DIST, 'admin.html')) ? 'admin.html' : 'admin/index.html'), 'utf8');
/noindex/.test(adminHtml) ? ok('/admin tiene noindex') : bad('/admin sin noindex');

// 3. Páginas legales
for (const p of ['aviso-de-privacidad', 'politica-de-cookies', 'politica-de-publicidad', 'terminos-y-condiciones', 'derechos-de-autor', 'contacto', 'sobre-nosotros'])
  existsSync(join(DIST, p + '.html')) ? ok(`Página legal: ${p}`) : bad(`Falta página legal: ${p}`);

// 4. AdSense apagado por defecto
const allHtml = htmls.map((f) => readFileSync(f, 'utf8')).join('\n');
const adsOn = process.env.PUBLIC_ADS_ENABLED === 'true';
if (!adsOn) {
  /<ins[^>]+class="adsbygoogle"|<script[^>]+src="[^"]*adsbygoogle\.js/.test(allHtml) ? bad('Hay código de anuncios con PUBLIC_ADS_ENABLED desactivado') : ok('Sin anuncios en el HTML (desactivados por defecto)');
}
// Nada de scripts de terceros embebidos directamente: se cargan solo tras consentimiento
/<script[^>]+src="https:\/\/(www\.googletagmanager|pagead2)/.test(allHtml) ? bad('Hay scripts de Google embebidos sin pasar por el consentimiento') : ok('Ningún script de Google se carga sin consentimiento');

// 5. Claves expuestas
const secretRes = [/sk-ant-[A-Za-z0-9_-]{10,}/, /ghp_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/, /ANTHROPIC_API_KEY\s*[:=]\s*["'][^"']+/, /ADMIN_PASSWORD\s*[:=]\s*["'][^"']+/, /SESSION_SECRET\s*[:=]\s*["'][^"']+/];
let leaks = 0;
for (const f of files.filter((f) => ['.html', '.js', '.json', '.txt', '.xml', '.css'].includes(extname(f)))) {
  const t = readFileSync(f, 'utf8'); for (const re of secretRes) if (re.test(t)) { leaks++; bad(`Posible secreto en ${f} (${re})`); }
}
ok(`Búsqueda de claves en ${files.length} archivos: ${leaks} hallazgos`);

// 6. Artículos
const arts = htmls.filter((f) => f.startsWith(join(DIST, 'articulo') + '/'));
arts.length >= 12 ? ok(`${arts.length} artículos publicados (mínimo 12)`) : bad(`Solo ${arts.length} artículos (mínimo 12)`);
for (const f of arts) { const h = readFileSync(f, 'utf8'); if (!/FAQPage|Preguntas frecuentes/.test(h)) bad(`${f}: sin FAQ`); if (!/<time datetime/.test(h)) bad(`${f}: sin fechas`); if (!/Por <strong>/.test(h)) bad(`${f}: sin autor`); if (!/href="\/articulo\//.test(h.split('prose-gp')[1] ?? '')) bad(`${f}: sin enlaces internos`); }

console.log(oks.map((m) => `  ✓ ${m}`).join('\n'));
if (errors.length) { console.error('\nERRORES:\n' + errors.map((m) => `  ✗ ${m}`).join('\n')); process.exit(1); }
console.log('\nVerificación completa: sin errores.');
