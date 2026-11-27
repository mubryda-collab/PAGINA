// Sesión firmada con HMAC-SHA256 (WebCrypto, disponible en Cloudflare Workers y Node 20+).
const enc = new TextEncoder();
const b64u = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmacKey(secret: string) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
export async function hmac(secret: string, data: string) {
  return new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(data)));
}
/** Comparación en tiempo constante (compara HMACs de ambos valores, no los valores directos). */
export async function safeEqual(secret: string, a: string, b: string) {
  const [x, y] = await Promise.all([hmac(secret, a), hmac(secret, b)]);
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
export async function createSession(secret: string, ttlSeconds = 8 * 3600, now = Date.now()) {
  const payload = b64u(enc.encode(JSON.stringify({ exp: Math.floor(now / 1000) + ttlSeconds, n: crypto.randomUUID() })));
  return `${payload}.${b64u(await hmac(secret, payload))}`;
}
export async function verifySession(secret: string, token: string | null | undefined, now = Date.now()) {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64u(sig), enc.encode(payload));
    if (!ok) return false;
    const { exp } = JSON.parse(new TextDecoder().decode(fromB64u(payload)));
    return typeof exp === 'number' && exp > Math.floor(now / 1000);
  } catch { return false; }
}
export function getCookie(header: string | null, name: string) {
  for (const part of (header || '').split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('='); }
  return null;
}
