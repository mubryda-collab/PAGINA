import { handle, type Env } from './server/handler';

interface WorkerEnv extends Env { ASSETS: { fetch(request: Request): Promise<Response> } }

// Cloudflare Workers (con assets estáticos): solo /api/* ejecuta código; el resto lo sirve dist/.
export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/admin')) return handle(request, env);
    return env.ASSETS.fetch(request);
  },
};
