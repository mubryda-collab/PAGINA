# GuíaPráctica México

Portal editorial en español (México) de recetas económicas, cocina de diario, celebraciones y organización de comidas. Astro + TypeScript + Tailwind CSS 4, sitio estático + un Cloudflare Worker para el panel.

> **Estado honesto:** el sitio compila, pasa 33 pruebas automáticas y el script de verificación. **NO se ha probado**: en un navegador real / móvil, en Cloudflare Pages, con una cuenta de GitHub real desde el panel, con la API de Claude real, ni con AdSense/GA4 reales. Ver [Limitaciones](#limitaciones-reales).

## Qué incluye

| Área | Contenido |
|---|---|
| Sitio | Portada, 8 categorías, listado paginado, 13 artículos, buscador (cliente), 404 |
| Herramientas | Comida para reuniones, presupuesto de cenas (MXN), menú semanal, conversor de medidas (todo en el navegador) |
| Panel `/admin` | Login, crear/editar/previsualizar artículos, borrador → aprobado → publicado, eliminar solo borradores, categorías, subir imágenes con registro de licencia, asistente IA |
| SEO | Sitemap, robots, canonical, Open Graph, JSON-LD (Article, BreadcrumbList, FAQPage), migas, URLs limpias |
| AdSense | Componente `Ad.astro`, 4 posiciones, `ads.txt` generado, **apagado por defecto** |
| Legal | Privacidad, cookies, publicidad, términos, derechos de autor, contacto, información editorial (borradores editables) |
| Seguridad | Sesión HMAC HttpOnly, CSRF, lista blanca de campos, cabeceras CSP, sin secretos en el frontend |

## Desarrollo local

```bash
npm install
npm run dev        # http://localhost:4321
npm test           # pruebas
npm run build      # genera dist/
npm run verify     # control de calidad sobre dist/
npm run backup     # zip del contenido en backups/
```

## Despliegue en producción (GitHub + Cloudflare Workers, plan gratuito)

El proyecto está preparado para **Workers con assets estáticos** (`wrangler.jsonc`, servicio llamado `pagina`). El sitio se sirve desde `dist/` y solo `/api/admin/*` ejecuta código (`src/worker.ts`).

1. **Sube el proyecto** al repositorio de GitHub (rama `main`, con `package.json` en la raíz).
2. En Cloudflare, en el servicio `pagina` → *Settings → Build*: **Build command** `npm run build` · **Deploy command** `npx wrangler deploy` · **Root directory** `/`.
3. **Variables de compilación** (*Settings → Build → Variables and secrets*): `NODE_VERSION=22`, `SITE_URL` (tu dominio final), `PUBLIC_CONTACT_EMAIL` y, cuando las tengas, las `PUBLIC_*` de AdSense/GA4. **Las `PUBLIC_*` deben ir aquí**, porque se aplican al compilar.
4. **Variables de ejecución** (*Settings → Variables and secrets*, tipo **Secret**): `ADMIN_PASSWORD`, `SESSION_SECRET` (32+ caracteres), `GITHUB_TOKEN`, `GITHUB_REPO` (`mubryda-collab/PAGINA`), `GITHUB_BRANCH` (`main`) y, opcional, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`.
5. **GITHUB_TOKEN** (para que el panel guarde artículos): GitHub → Settings → Developer settings → *Fine-grained tokens*; solo este repositorio y permiso **Contents: Read and write**. Cada guardado crea un commit y Cloudflare vuelve a compilar.
6. **Dominio propio**: servicio → *Settings → Domains & Routes → Add*; luego actualiza `SITE_URL` y vuelve a desplegar.
7. **Search Console**: añade la propiedad, pon el token del meta en `PUBLIC_SEARCH_CONSOLE_TOKEN` y envía `https://tudominio.com/sitemap-index.xml`.

Generar un `SESSION_SECRET`: `openssl rand -base64 48`.

> Si prefieres **Cloudflare Pages** en lugar de Workers, el panel necesitaría una carpeta `functions/` (no incluida). Esta versión está validada solo con `wrangler deploy --dry-run`, no con un despliegue real.

## Panel de administración

Entra en `/admin`. Flujo de contenido:

1. **Borrador** (se guarda en `src/content/articulos/<slug>.md`, no se publica).
2. **Aprobar**: exige indicar quién lo revisó.
3. **Publicar**: bloqueado si hay fuentes marcadas «POR VERIFICAR». El estado nunca lo decide el navegador, lo decide el servidor.

Solo se pueden eliminar borradores. Las imágenes exigen autor, licencia y origen, y se anotan en `src/data/provenance.json`.

**Asistente IA** (opcional): con `ANTHROPIC_API_KEY` en el servidor propone títulos, estructura, borradores, FAQ y SEO. Solo genera borradores; lo que no pueda respaldar lo lista como «fuentes por verificar». La clave nunca llega al navegador.

## Conectar Google AdSense

Los anuncios están **desactivados** (`PUBLIC_ADS_ENABLED=false`) y no se renderiza ningún código publicitario hasta que lo actives.

1. Publica el sitio con dominio propio, contenido original y páginas legales completas (rellena `src/data/legal.json`).
2. Solicita el alta en AdSense con tu cuenta de Google. **La aprobación depende de Google; nadie puede garantizarla.**
3. Cuando te aprueben, crea los bloques de anuncios en AdSense (display adaptable) y copia sus IDs.
4. En Cloudflare define: `PUBLIC_ADSENSE_CLIENT=ca-pub-…`, `PUBLIC_ADSENSE_SLOT_TOP`, `…_INARTICLE`, `…_END`, `…_SIDEBAR` y finalmente `PUBLIC_ADS_ENABLED=true`. (Opcional: `PUBLIC_ADSENSE_AUTO_ADS=true`.)
5. Vuelve a desplegar. `/ads.txt` se genera solo con tu ID. Los anuncios solo cargan si el visitante acepta cookies de publicidad.

No pidas clics, no te hagas clic a ti mismo y no coloques anuncios que parezcan contenido: viola las políticas de Google.

## Datos legales que debes completar

Edita `src/data/legal.json` (responsable, domicilio, correo) y `PUBLIC_CONTACT_EMAIL`. Mientras estén vacíos, las páginas muestran `[COMPLETAR]`. Los textos legales son **modelos generales**: pásalos por un abogado (LFPDPPP, aviso de privacidad, términos, jurisdicción).

## Derechos de autor

El sitio usa solo ilustraciones generadas por código (`CoverArt.astro`) y emojis. No se descargó ninguna imagen de terceros. Cualquier imagen nueva debe registrarse en `src/data/provenance.json` (el panel lo hace).

## Seguridad: qué hay y qué falta

- Sesión firmada (HMAC-SHA256, 8 h), cookie `HttpOnly; Secure; SameSite=Strict`, cabecera anti-CSRF y comprobación de `Origin`.
- Frontmatter guardado como JSON (sin inyección), campos en lista blanca, imágenes validadas por firma binaria y tamaño, previsualización con DOMPurify.
- CSP en `public/_headers` (incluye `'unsafe-inline'` en scripts por compatibilidad con AdSense/GA).
- **Falta:** limitación real de intentos de login (usa *Cloudflare Rate Limiting/Turnstile* o Cloudflare Access delante de `/admin*`; recomendado), 2FA.
- Respaldo: el historial de Git es la copia principal; `npm run backup` genera un zip adicional.

## Contenido

Los 13 artículos son borradores **escritos con ayuda de IA**, de cocina casera, sin precios ni estadísticas y sin fuentes inventadas. **No se cocinó cada receta**: cantidades y tiempos son aproximados. Revísalos, pruébalos y marca quién los revisó antes de considerarlos definitivos.

## Limitaciones reales

- Interfaz no probada en navegador ni en móvil (diseño responsive hecho por código, sin verificación visual).
- Panel y API probados solo con un GitHub y una API de Claude **simulados**; el Worker solo se validó con `wrangler deploy --dry-run`.
- La página `/admin` es estática y pública (sin secretos); la API exige sesión.
- AdSense, GA4 y Search Console requieren tus cuentas; nada está conectado.
- Sin imágenes fotográficas; para mejorar SEO/engagement sube fotos propias.
- Texto legal pendiente de revisión profesional.
