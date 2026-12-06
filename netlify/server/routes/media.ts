import { getStore } from '@netlify/blobs';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { db, mediaUploads } from '../../../db/index.ts';
import type { AppEnv } from '../lib/context.ts';

// Files are stored as fixed-size chunks so uploads stay small per request and
// video playback can be served with HTTP Range responses (needed by iOS Safari).
const CHUNK_SIZE = 2 * 1024 * 1024;
const LIMITS = { video: 120 * 1024 * 1024, image: 10 * 1024 * 1024 } as const;
const store = () => getStore({ name: 'media', consistency: 'strong' });

type UploadRow = typeof mediaUploads.$inferSelect;
const rowCache = new Map<string, UploadRow>();

async function loadUpload(id: string): Promise<UploadRow | null> {
  const cached = rowCache.get(id);
  if (cached) return cached;
  const [row] = await db.select().from(mediaUploads).where(eq(mediaUploads.id, id));
  if (row?.complete) rowCache.set(id, row);
  return row ?? null;
}

/** Authenticated upload endpoints, mounted under /api/media. */
export const mediaUploadRoutes = new Hono<AppEnv>();

mediaUploadRoutes.post('/uploads', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = body.kind === 'image' ? 'image' : body.kind === 'video' ? 'video' : null;
  const size = Number(body.size);
  const contentType = typeof body.contentType === 'string' ? body.contentType.slice(0, 100) : '';
  if (!kind) return c.json({ error: 'kind must be video or image.' }, 400);
  if (!Number.isFinite(size) || size <= 0) return c.json({ error: 'File is empty.' }, 400);
  if (size > LIMITS[kind]) {
    return c.json({ error: `File is too large (max ${Math.round(LIMITS[kind] / 1024 / 1024)} MB).` }, 413);
  }
  if (!contentType.startsWith(kind === 'video' ? 'video/' : 'image/')) {
    return c.json({ error: `Please choose a ${kind} file.` }, 400);
  }
  const id = crypto.randomUUID();
  const chunks = Math.ceil(size / CHUNK_SIZE);
  await db.insert(mediaUploads).values({
    id,
    ownerId: c.get('uid'),
    kind,
    contentType,
    size,
    chunkSize: CHUNK_SIZE,
    chunks,
  });
  return c.json({ id, chunkSize: CHUNK_SIZE, chunks });
});

mediaUploadRoutes.put('/uploads/:id/:n', async (c) => {
  const id = c.req.param('id');
  const n = Number(c.req.param('n'));
  const [row] = await db
    .select()
    .from(mediaUploads)
    .where(and(eq(mediaUploads.id, id), eq(mediaUploads.ownerId, c.get('uid'))));
  if (!row) return c.json({ error: 'Upload not found.' }, 404);
  if (row.complete) return c.json({ error: 'Upload already finished.' }, 409);
  if (!Number.isInteger(n) || n < 0 || n >= row.chunks) return c.json({ error: 'Bad chunk index.' }, 400);
  const buf = await c.req.arrayBuffer();
  const expected = n < row.chunks - 1 ? row.chunkSize : row.size - row.chunkSize * (row.chunks - 1);
  if (buf.byteLength !== expected) return c.json({ error: 'Chunk size mismatch.' }, 400);
  await store().set(`${id}/${n}`, buf);
  return c.json({ ok: true });
});

mediaUploadRoutes.post('/uploads/:id/complete', async (c) => {
  const id = c.req.param('id');
  const [row] = await db
    .select()
    .from(mediaUploads)
    .where(and(eq(mediaUploads.id, id), eq(mediaUploads.ownerId, c.get('uid'))));
  if (!row) return c.json({ error: 'Upload not found.' }, 404);
  const { blobs } = await store().list({ prefix: `${id}/` });
  if (blobs.length < row.chunks) return c.json({ error: 'Some parts of the file are missing. Please retry.' }, 409);
  await db.update(mediaUploads).set({ complete: true }).where(eq(mediaUploads.id, id));
  return c.json({ url: `/api/media/${row.kind === 'video' ? 'v' : 'i'}/${id}` });
});

/** Public read endpoint: GET /api/media/:kind/:id with Range support. */
export async function serveMedia(req: Request, id: string): Promise<Response> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found', { status: 404 });
  const row = await loadUpload(id);
  if (!row || !row.complete) return new Response('Not found', { status: 404 });

  const headers = new Headers({
    'Content-Type': row.contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  const blobStore = store();
  const readChunk = async (n: number) => {
    const data = await blobStore.get(`${id}/${n}`, { type: 'arrayBuffer' });
    if (!data) throw new Error('missing chunk');
    return new Uint8Array(data);
  };

  const range = req.headers.get('range');
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (match && (match[1] || match[2])) {
    let start: number;
    let end: number;
    if (match[1]) {
      start = Number(match[1]);
      end = match[2] ? Math.min(Number(match[2]), row.size - 1) : row.size - 1;
    } else {
      start = Math.max(0, row.size - Number(match[2]));
      end = row.size - 1;
    }
    if (start >= row.size || start > end) {
      headers.set('Content-Range', `bytes */${row.size}`);
      return new Response(null, { status: 416, headers });
    }
    // Serve at most up to the end of the chunk containing `start`; players request the rest.
    const chunkIdx = Math.floor(start / row.chunkSize);
    const chunkStart = chunkIdx * row.chunkSize;
    end = Math.min(end, chunkStart + row.chunkSize - 1);
    const chunk = await readChunk(chunkIdx);
    const slice = chunk.subarray(start - chunkStart, end - chunkStart + 1);
    headers.set('Content-Range', `bytes ${start}-${end}/${row.size}`);
    headers.set('Content-Length', String(slice.byteLength));
    return new Response(req.method === 'HEAD' ? null : slice, { status: 206, headers });
  }

  headers.set('Content-Length', String(row.size));
  if (row.kind === 'image') headers.set('Netlify-CDN-Cache-Control', 'public, max-age=31536000, immutable, durable');
  if (req.method === 'HEAD') return new Response(null, { status: 200, headers });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (let n = 0; n < row.chunks; n += 1) controller.enqueue(await readChunk(n));
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });
  return new Response(stream, { status: 200, headers });
}
