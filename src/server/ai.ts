import type { Fetch } from './github';

export interface AiEnv { ANTHROPIC_API_KEY?: string; ANTHROPIC_MODEL?: string }
export type AiAction = 'titles' | 'outline' | 'draft' | 'faq' | 'seo';

const SYSTEM = `Eres redactor editorial de GuíaPráctica México, un portal de cocina cotidiana y organización para hogares en México.
Reglas estrictas:
- Español de México, claro y útil. Moneda MXN. Contenido ORIGINAL; nunca copies textos de terceros.
- NO inventes datos, cifras, precios, estudios, fuentes, URLs, citas ni experiencias personales ("yo probé", "mi abuela").
- Las cantidades son aproximadas y de cocina casera; dilo cuando corresponda.
- Si un dato necesita respaldo, no lo afirmes: añádelo a "fuentes_por_verificar" con el motivo, para que una persona lo verifique.
- Solo generas BORRADORES. Una persona revisará y aprobará antes de publicar.
- Nada de contenido relleno, repetitivo o superficial.
- Responde ÚNICAMENTE con un objeto JSON válido, sin texto antes o después y sin bloques de código.`;

export function buildPrompt(action: AiAction, input: { topic?: string; category?: string; notes?: string; body?: string; title?: string; existing?: { slug: string; title: string }[] }) {
  const ctx = `Tema: ${input.topic ?? input.title ?? ''}\nCategoría: ${input.category ?? ''}\nNotas del editor: ${input.notes ?? ''}`;
  const links = (input.existing ?? []).slice(0, 60).map((a) => `- ${a.slug}: ${a.title}`).join('\n');
  switch (action) {
    case 'titles': return `${ctx}\nPropón 6 títulos distintos (máx. 90 caracteres, sin clickbait). JSON: {"titles": ["..."]}`;
    case 'outline': return `${ctx}\nCrea la estructura de un artículo útil. JSON: {"outline":[{"h2":"...","puntos":["..."]}]}`;
    case 'draft': return `${ctx}\nArtículos existentes para enlaces internos (usa solo estos slugs):\n${links || '(ninguno)'}\nEscribe un borrador completo (700 a 1100 palabras) en Markdown, con encabezados ## y listas, SIN el título H1. Enlaza internamente con el formato [texto](/articulo/slug). JSON: {"title":"...","description":"50 a 160 caracteres","body_markdown":"...","faq":[{"q":"...","a":"..."}],"seo":{"title":"máx 60","description":"máx 160"},"fuentes_por_verificar":[{"title":"...","motivo":"..."}]}`;
    case 'faq': return `Título: ${input.title ?? ''}\nCuerpo:\n${(input.body ?? '').slice(0, 6000)}\nCrea 3 a 5 preguntas frecuentes pertinentes con respuestas basadas SOLO en el cuerpo y conocimiento general prudente. JSON: {"faq":[{"q":"...","a":"..."}]}`;
    case 'seo': return `Título: ${input.title ?? ''}\nCuerpo:\n${(input.body ?? '').slice(0, 6000)}\nArtículos existentes:\n${links || '(ninguno)'}\nPropón metadatos SEO y hasta 4 enlaces internos relevantes (solo slugs existentes). JSON: {"seo":{"title":"máx 60","description":"máx 160"},"enlaces_internos":[{"slug":"...","motivo":"..."}]}`;
  }
}

export function extractJson(text: string): any {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = t.indexOf('{'), end = t.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('La IA no devolvió JSON.');
  return JSON.parse(t.slice(start, end + 1));
}

export async function callClaude(env: AiEnv, prompt: string, f: Fetch = fetch): Promise<any> {
  if (!env.ANTHROPIC_API_KEY) throw Object.assign(new Error('Falta ANTHROPIC_API_KEY en el servidor.'), { status: 503 });
  const r = await f('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 4000, system: SYSTEM, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!r.ok) throw Object.assign(new Error(`La API de Claude respondió ${r.status}.`), { status: 502 });
  const j: any = await r.json();
  const text = (j.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  return extractJson(text);
}
