import type { Config } from '@netlify/server';
import { analyzeShort, moderateComment, type ApiResult } from './decisions.ts';

const routes: Record<string, (payload: unknown) => Promise<ApiResult>> = {
  '/api/decisions/analyze-short': analyzeShort,
  '/api/decisions/moderate-comment': moderateComment,
};

export default async (req: Request) => {
  const { pathname } = new URL(req.url);
  const handler = routes[pathname];

  if (!handler) {
    return Response.json({ error: 'Not found.' }, { status: 404 });
  }
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { Allow: 'POST' } });
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const { status, body } = await handler(payload);
  return Response.json(body, { status });
};

export const config: Config = {
  path: '/api/*',
};
