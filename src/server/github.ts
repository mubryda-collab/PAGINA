export interface GhEnv { GITHUB_TOKEN?: string; GITHUB_REPO?: string; GITHUB_BRANCH?: string }
export type Fetch = typeof fetch;

const utf8 = {
  enc: (s: string) => { const b = new TextEncoder().encode(s); let r = ''; b.forEach((x) => (r += String.fromCharCode(x))); return btoa(r); },
  dec: (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0))),
};
export class GhError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export function github(env: GhEnv, f: Fetch = fetch) {
  const repo = env.GITHUB_REPO || '', branch = env.GITHUB_BRANCH || 'main';
  if (!env.GITHUB_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new GhError(503, 'GitHub no está configurado (GITHUB_TOKEN / GITHUB_REPO).');
  const base = `https://api.github.com/repos/${repo}/contents/`;
  const headers = { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'guiapractica-admin', 'X-GitHub-Api-Version': '2022-11-28' };
  const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');

  async function req(method: string, path: string, body?: unknown) {
    const url = `${base}${enc(path)}${method === 'GET' ? `?ref=${encodeURIComponent(branch)}` : ''}`;
    const r = await f(url, { method, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r;
  }
  return {
    async list(dir: string): Promise<{ name: string; path: string; sha: string }[]> {
      const r = await req('GET', dir);
      if (r.status === 404) return [];
      if (!r.ok) throw new GhError(502, `GitHub respondió ${r.status} al listar.`);
      return ((await r.json()) as any[]).filter((x) => x.type === 'file');
    },
    async get(path: string): Promise<{ text: string; sha: string } | null> {
      const r = await req('GET', path);
      if (r.status === 404) return null;
      if (!r.ok) throw new GhError(502, `GitHub respondió ${r.status} al leer.`);
      const j: any = await r.json();
      return { text: utf8.dec(j.content), sha: j.sha };
    },
    async put(path: string, text: string, message: string, sha?: string, isBase64 = false) {
      const r = await req('PUT', path, { message, branch, content: isBase64 ? text : utf8.enc(text), ...(sha ? { sha } : {}) });
      if (r.status === 409 || r.status === 422) throw new GhError(409, 'Conflicto: el archivo cambió en GitHub. Recarga e inténtalo de nuevo.');
      if (!r.ok) throw new GhError(502, `GitHub respondió ${r.status} al guardar (revisa los permisos del token).`);
      return ((await r.json()) as any).content.sha as string;
    },
    async del(path: string, sha: string, message: string) {
      const r = await req('DELETE', path, { message, branch, sha });
      if (!r.ok) throw new GhError(502, `GitHub respondió ${r.status} al eliminar.`);
    },
  };
}
