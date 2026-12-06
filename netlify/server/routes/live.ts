import { and, asc, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { db, liveEvents, liveFrames, liveStreams, liveViewers } from '../../../db/index.ts';
import { cleanText, getProfileCard, type AppEnv } from '../lib/context.ts';

export const liveRoutes = new Hono<AppEnv>();

/** Gift catalogue (values are points shown on the host's gift total). */
export const GIFTS: Record<string, number> = {
  rose: 1,
  heart: 5,
  star: 10,
  fire: 20,
  crown: 50,
  rocket: 100,
  galaxy: 500,
};

const HEARTBEAT_MS = 30_000;
const VIEWER_WINDOW_MS = 15_000;

function serializeStream(s: typeof liveStreams.$inferSelect, viewers: number) {
  const stale = Date.now() - s.lastHeartbeat.getTime() > HEARTBEAT_MS;
  return {
    id: s.id,
    hostId: s.hostId,
    hostName: s.hostName,
    hostHandle: s.hostHandle,
    hostAvatar: s.hostAvatar,
    title: s.title,
    status: s.status === 'live' && stale ? 'ended' : s.status,
    likes: s.likes,
    giftsTotal: s.giftsTotal,
    peakViewers: s.peakViewers,
    viewers,
    startedAtMs: s.startedAt.getTime(),
    endedAtMs: s.endedAt ? s.endedAt.getTime() : null,
  };
}

async function viewerCounts(ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const since = new Date(Date.now() - VIEWER_WINDOW_MS);
  const rows = await db
    .select({ streamId: liveViewers.streamId, n: sql<number>`count(*)::int` })
    .from(liveViewers)
    .where(and(inArray(liveViewers.streamId, ids), gt(liveViewers.lastSeen, since)))
    .groupBy(liveViewers.streamId);
  return new Map(rows.map((r) => [r.streamId, r.n]));
}

liveRoutes.get('/', async (c) => {
  const since = new Date(Date.now() - HEARTBEAT_MS);
  const rows = await db
    .select()
    .from(liveStreams)
    .where(and(eq(liveStreams.status, 'live'), gt(liveStreams.lastHeartbeat, since)))
    .orderBy(desc(liveStreams.startedAt))
    .limit(50);
  const counts = await viewerCounts(rows.map((r) => r.id));
  const frames = rows.length
    ? await db
        .select({ streamId: liveFrames.streamId, frame: liveFrames.frame })
        .from(liveFrames)
        .where(inArray(liveFrames.streamId, rows.map((r) => r.id)))
    : [];
  const frameMap = new Map(frames.map((f) => [f.streamId, f.frame]));
  return c.json({
    streams: rows.map((r) => ({ ...serializeStream(r, counts.get(r.id) ?? 0), thumbnail: frameMap.get(r.id) ?? null })),
  });
});

liveRoutes.post('/', async (c) => {
  const uid = c.get('uid');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const title = cleanText(body.title, 80) || 'LIVE now';
  const host = await getProfileCard(uid, c.get('token'), true);
  if (!host) return c.json({ error: 'Profile not found.' }, 400);
  await db
    .update(liveStreams)
    .set({ status: 'ended', endedAt: new Date() })
    .where(and(eq(liveStreams.hostId, uid), eq(liveStreams.status, 'live')));
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(liveStreams)
    .values({
      id,
      hostId: uid,
      hostName: host.displayName,
      hostHandle: host.handle,
      hostAvatar: host.avatarUrl,
      title,
    })
    .returning();
  return c.json({ stream: serializeStream(row, 0) });
});

liveRoutes.post('/:id/end', async (c) => {
  const id = c.req.param('id');
  const [row] = await db
    .update(liveStreams)
    .set({ status: 'ended', endedAt: new Date() })
    .where(and(eq(liveStreams.id, id), eq(liveStreams.hostId, c.get('uid'))))
    .returning();
  if (!row) return c.json({ error: 'Not found' }, 404);
  await db.delete(liveFrames).where(eq(liveFrames.streamId, id));
  const [{ n: comments } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(liveEvents)
    .where(and(eq(liveEvents.streamId, id), eq(liveEvents.kind, 'comment')));
  const [{ n: totalViewers } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(liveViewers)
    .where(eq(liveViewers.streamId, id));
  return c.json({ stream: serializeStream(row, 0), summary: { comments, totalViewers } });
});

liveRoutes.post('/:id/frame', async (c) => {
  const id = c.req.param('id');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const frame = typeof body.frame === 'string' ? body.frame : '';
  if (!frame.startsWith('data:image/jpeg;base64,') || frame.length > 300_000) {
    return c.json({ error: 'Bad frame' }, 400);
  }
  const [row] = await db
    .update(liveStreams)
    .set({ lastHeartbeat: new Date() })
    .where(and(eq(liveStreams.id, id), eq(liveStreams.hostId, c.get('uid')), eq(liveStreams.status, 'live')))
    .returning({ id: liveStreams.id });
  if (!row) return c.json({ error: 'This LIVE has ended.' }, 409);
  await db
    .insert(liveFrames)
    .values({ streamId: id, frame, updatedAt: new Date() })
    .onConflictDoUpdate({ target: liveFrames.streamId, set: { frame, updatedAt: new Date() } });
  return c.json({ ok: true });
});

liveRoutes.get('/:id/state', async (c) => {
  const id = c.req.param('id');
  const uid = c.get('uid');
  const after = Number(c.req.query('after') ?? 0) || 0;
  const frameAt = Number(c.req.query('frameAt') ?? 0) || 0;
  const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, id));
  if (!stream) return c.json({ error: 'LIVE not found.' }, 404);
  const isHost = stream.hostId === uid;
  if (!isHost && stream.status === 'live') {
    await db
      .insert(liveViewers)
      .values({ streamId: id, userId: uid, lastSeen: new Date() })
      .onConflictDoUpdate({
        target: [liveViewers.streamId, liveViewers.userId],
        set: { lastSeen: new Date() },
      });
  }
  const counts = await viewerCounts([id]);
  const viewers = counts.get(id) ?? 0;
  if (viewers > stream.peakViewers) {
    await db.update(liveStreams).set({ peakViewers: viewers }).where(eq(liveStreams.id, id));
    stream.peakViewers = viewers;
  }
  const events = after
    ? await db
        .select()
        .from(liveEvents)
        .where(and(eq(liveEvents.streamId, id), gt(liveEvents.id, after)))
        .orderBy(asc(liveEvents.id))
        .limit(80)
    : (
        await db
          .select()
          .from(liveEvents)
          .where(eq(liveEvents.streamId, id))
          .orderBy(desc(liveEvents.id))
          .limit(30)
      ).reverse();
  let frame: string | null = null;
  let frameUpdatedAt = frameAt;
  if (!isHost) {
    const [f] = await db.select().from(liveFrames).where(eq(liveFrames.streamId, id));
    if (f && f.updatedAt.getTime() > frameAt) {
      frame = f.frame;
      frameUpdatedAt = f.updatedAt.getTime();
    }
  }
  return c.json({
    stream: serializeStream(stream, viewers),
    events: events.map((e) => ({
      id: e.id,
      userId: e.userId,
      userName: e.userName,
      userAvatar: e.userAvatar,
      kind: e.kind,
      body: e.body,
      giftId: e.giftId,
      createdAtMs: e.createdAt.getTime(),
    })),
    frame,
    frameAt: frameUpdatedAt,
  });
});

liveRoutes.post('/:id/events', async (c) => {
  const id = c.req.param('id');
  const uid = c.get('uid');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = ['comment', 'gift', 'like', 'join'].includes(String(body.kind)) ? String(body.kind) : null;
  if (!kind) return c.json({ error: 'Bad event' }, 400);
  const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, id));
  if (!stream || stream.status !== 'live') return c.json({ error: 'This LIVE has ended.' }, 409);
  const user = await getProfileCard(uid, c.get('token'));
  if (!user) return c.json({ error: 'Profile not found.' }, 400);
  let text = '';
  let giftId: string | null = null;
  if (kind === 'comment') {
    text = cleanText(body.body, 150);
    if (!text) return c.json({ error: 'Write something first.' }, 400);
  } else if (kind === 'gift') {
    giftId = typeof body.giftId === 'string' && GIFTS[body.giftId] ? body.giftId : null;
    if (!giftId) return c.json({ error: 'Unknown gift' }, 400);
    await db
      .update(liveStreams)
      .set({ giftsTotal: sql`${liveStreams.giftsTotal} + ${GIFTS[giftId]}` })
      .where(eq(liveStreams.id, id));
  } else if (kind === 'like') {
    const count = Math.max(1, Math.min(50, Math.round(Number(body.count) || 1)));
    text = String(count);
    await db
      .update(liveStreams)
      .set({ likes: sql`${liveStreams.likes} + ${count}` })
      .where(eq(liveStreams.id, id));
  }
  const [row] = await db
    .insert(liveEvents)
    .values({
      streamId: id,
      userId: uid,
      userName: user.displayName,
      userAvatar: user.avatarUrl,
      kind,
      body: text,
      giftId,
    })
    .returning();
  return c.json({ event: { id: row.id, kind, body: text, giftId, createdAtMs: row.createdAt.getTime() } });
});
