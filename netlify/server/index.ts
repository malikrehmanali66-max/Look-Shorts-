import type { Config } from '@netlify/server';
import { Hono } from 'hono';
import { analyzeShort, moderateComment, type ApiResult } from './decisions.ts';
import type { AppEnv } from './lib/context.ts';
import { verifyFirebaseToken } from './lib/firebase.ts';
import { dmRoutes } from './routes/dm.ts';
import { liveRoutes } from './routes/live.ts';
import { mediaUploadRoutes, serveMedia } from './routes/media.ts';
import { socialRoutes } from './routes/social.ts';

const app = new Hono<AppEnv>();
const api = new Hono<AppEnv>();

// ---- Public endpoints ----
const decisionRoutes: Record<string, (payload: unknown) => Promise<ApiResult>> = {
  'analyze-short': analyzeShort,
  'moderate-comment': moderateComment,
};
api.post('/decisions/:name', async (c) => {
  const handler = decisionRoutes[c.req.param('name')];
  if (!handler) return c.json({ error: 'Not found.' }, 404);
  const payload = await c.req.json().catch(() => undefined);
  if (payload === undefined) return c.json({ error: 'Request body must be valid JSON.' }, 400);
  const { status, body } = await handler(payload);
  return c.json(body, status as 200);
});

api.on(['GET', 'HEAD'], '/media/:kind/:id', (c) => serveMedia(c.req.raw, c.req.param('id')));

// ---- Everything else requires a signed-in Firebase user ----
api.use('*', async (c, next) => {
  const header = c.req.header('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const uid = token ? await verifyFirebaseToken(token) : null;
  if (!uid) return c.json({ error: 'Please sign in again.' }, 401);
  c.set('uid', uid);
  c.set('token', token);
  await next();
});

api.route('/media', mediaUploadRoutes);
api.route('/dm', dmRoutes);
api.route('/live', liveRoutes);
api.route('/', socialRoutes);

api.notFound((c) => c.json({ error: 'Not found.' }, 404));
api.onError((err, c) => {
  console.error('API error', err);
  return c.json({ error: 'Something went wrong. Please try again.' }, 500);
});

app.route('/api', api);

// ---- App routes (/video/:id, /@handle, /tag/:tag ...) fall back to the single-page app ----
let indexHtml: { deploy: string; html: string } | null = null;
app.get('*', async (c) => {
  const { pathname, origin } = new URL(c.req.url);
  if (/\.[a-z0-9]{2,5}$/i.test(pathname)) return c.text('Not found', 404);
  const deploy = process.env.DEPLOY_ID ?? 'dev';
  if (!indexHtml || indexHtml.deploy !== deploy) {
    const res = await fetch(`${origin}/`, { headers: { accept: 'text/html' } });
    if (!res.ok) return c.text('Not found', 404);
    indexHtml = { deploy, html: await res.text() };
  }
  return c.html(indexHtml.html, 200, { 'Cache-Control': 'public, max-age=0, must-revalidate' });
});

export default app;

export const config: Config = {
  path: '/*',
};
