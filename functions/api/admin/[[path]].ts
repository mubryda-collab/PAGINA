import { handle, type Env } from '../../../src/server/handler';

// Cloudflare Pages Function: atiende /api/admin/*
export const onRequest = ({ request, env }: { request: Request; env: Env }) => handle(request, env);
