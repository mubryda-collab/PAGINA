import type { APIRoute } from 'astro';
// ads.txt se genera desde la variable PUBLIC_ADSENSE_CLIENT. Sin ID real, no se publica ninguna línea (no se inventan códigos).
export const GET: APIRoute = () => {
  const client = (import.meta.env.PUBLIC_ADSENSE_CLIENT || '').trim();
  const m = /^ca-pub-(\d+)$/.exec(client);
  const body = m
    ? `google.com, pub-${m[1]}, DIRECT, f08c47fec0942fa0\n`
    : '# ads.txt vacío: define PUBLIC_ADSENSE_CLIENT (ca-pub-XXXXXXXXXXXXXXXX) y vuelve a desplegar.\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
