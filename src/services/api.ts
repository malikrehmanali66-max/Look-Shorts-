import { auth } from '../firebase';
import type {
  ActivityItem,
  BlockedUser,
  Conversation,
  DbComment,
  DirectMessage,
  DraftData,
  DraftItem,
  FeedMetaEntry,
  GeoInfo,
  LiveEvent,
  LiveStream,
  ProfileCard,
  ShortMeta,
  UserSettings,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function authHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

/** JSON request against the Look Shorts API with the signed-in user's Firebase token. */
export async function apiFetch<T>(
  path: string,
  init: { method?: string; body?: unknown; raw?: BodyInit; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = await authHeader();
  let body: BodyInit | undefined;
  if (init.raw !== undefined) {
    body = init.raw;
    headers['Content-Type'] = 'application/octet-stream';
  } else if (init.body !== undefined) {
    body = JSON.stringify(init.body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (body ? 'POST' : 'GET'),
    headers,
    body,
    signal: init.signal,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof data.error === 'string' && data.error ? data.error : `Request failed (${res.status}).`;
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export interface SyncState {
  profile: ProfileCard | null;
  settings: UserSettings;
  savedIds: string[];
  notInterested: { shortId: string; authorId: string | null }[];
  blocks: BlockedUser[];
  blockedBy: string[];
  unreadActivity: number;
  unreadDms: number;
  geo: GeoInfo;
}

export const api = {
  sync: () => apiFetch<SyncState>('/me/sync', { method: 'POST', body: {} }),
  updateSettings: (patch: Partial<UserSettings>) =>
    apiFetch<{ settings: UserSettings }>('/me/settings', { method: 'PUT', body: patch }),
  userCard: (uid: string) =>
    apiFetch<{ profile: ProfileCard | null; privateAccount: boolean }>(`/users/${encodeURIComponent(uid)}/card`),
  lookupHandles: (handles: string[]) =>
    apiFetch<{ users: { uid: string; handle: string; displayName: string }[] }>('/users/lookup', {
      body: { handles },
    }),

  feedMeta: (ids: string[]) =>
    apiFetch<{ items: Record<string, FeedMetaEntry> }>(`/feed/meta?ids=${ids.map(encodeURIComponent).join(',')}`),
  setShortMeta: (shortId: string, meta: Partial<ShortMeta>) =>
    apiFetch<{ ok: true; country: string | null; city: string | null }>(
      `/shorts/${encodeURIComponent(shortId)}/meta`,
      { body: meta },
    ),
  patchShortMeta: (shortId: string, patch: Partial<ShortMeta>) =>
    apiFetch<{ ok: true }>(`/shorts/${encodeURIComponent(shortId)}/meta`, { method: 'PATCH', body: patch }),
  recordView: (shortId: string) => apiFetch(`/shorts/${encodeURIComponent(shortId)}/view`, { body: {} }),

  save: (shortId: string) => apiFetch(`/shorts/${encodeURIComponent(shortId)}/save`, { body: {} }),
  unsave: (shortId: string) => apiFetch(`/shorts/${encodeURIComponent(shortId)}/save`, { method: 'DELETE' }),
  notInterested: (shortId: string, authorId: string) =>
    apiFetch(`/shorts/${encodeURIComponent(shortId)}/not-interested`, { body: { authorId } }),
  undoNotInterested: (shortId: string) =>
    apiFetch(`/shorts/${encodeURIComponent(shortId)}/not-interested`, { method: 'DELETE' }),
  report: (targetType: 'short' | 'user' | 'comment' | 'live' | 'message', targetId: string, reason: string, details = '') =>
    apiFetch('/reports', { body: { targetType, targetId, reason, details } }),
  blocks: () => apiFetch<{ blocks: BlockedUser[] }>('/blocks'),
  block: (user: BlockedUser) => apiFetch('/blocks', { body: user }),
  unblock: (uid: string) => apiFetch(`/blocks/${encodeURIComponent(uid)}`, { method: 'DELETE' }),

  comments: (shortId: string) =>
    apiFetch<{
      comments: DbComment[];
      likes: Record<string, number>;
      likedByMe: string[];
      pinnedId: string | null;
    }>(`/shorts/${encodeURIComponent(shortId)}/comments`),
  addComment: (
    shortId: string,
    payload: { text: string; parentId?: string | null; mentions?: string[]; shortTitle?: string },
  ) => apiFetch<{ comment: DbComment }>(`/shorts/${encodeURIComponent(shortId)}/comments`, { body: payload }),
  deleteComment: (id: string) => apiFetch(`/comments/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  likeComment: (id: string, shortId: string) =>
    apiFetch(`/comments/${encodeURIComponent(id)}/like`, { body: { shortId } }),
  unlikeComment: (id: string) => apiFetch(`/comments/${encodeURIComponent(id)}/like`, { method: 'DELETE' }),
  pinComment: (shortId: string, commentId: string) =>
    apiFetch(`/shorts/${encodeURIComponent(shortId)}/pin`, { body: { commentId } }),
  unpinComment: (shortId: string) => apiFetch(`/shorts/${encodeURIComponent(shortId)}/pin`, { method: 'DELETE' }),
  mentions: (shortId: string, text: string, recipientIds: string[]) =>
    apiFetch('/mentions', { body: { shortId, text, recipientIds } }),
  notify: (recipientId: string, type: 'like' | 'comment' | 'follow', shortId?: string, text?: string) =>
    apiFetch('/notify', { body: { recipientId, type, shortId, text } }).catch(() => undefined),

  activity: () => apiFetch<{ items: ActivityItem[] }>('/activity'),
  markActivityRead: () => apiFetch('/activity/read', { body: {} }),

  drafts: () => apiFetch<{ drafts: DraftItem[] }>('/drafts'),
  createDraft: (status: 'draft' | 'private', data: DraftData) =>
    apiFetch<{ id: string }>('/drafts', { body: { status, data } }),
  updateDraft: (id: string, patch: { status?: 'draft' | 'private'; data?: DraftData }) =>
    apiFetch(`/drafts/${encodeURIComponent(id)}`, { method: 'PUT', body: patch }),
  deleteDraft: (id: string) => apiFetch(`/drafts/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  conversations: () => apiFetch<{ conversations: Conversation[] }>('/dm/conversations'),
  unreadDms: () => apiFetch<{ unread: number }>('/dm/unread'),
  messages: (otherUid: string, after = 0) =>
    apiFetch<{
      messages: DirectMessage[];
      likedIds?: number[];
      otherReadAtMs: number;
      other?: ProfileCard | null;
      cannotMessageReason?: string | null;
    }>(`/dm/${encodeURIComponent(otherUid)}/messages${after ? `?after=${after}` : ''}`),
  sendMessage: (
    otherUid: string,
    msg: { kind: DirectMessage['kind']; body?: string; shortId?: string; mediaUrl?: string; posterUrl?: string },
  ) => apiFetch<{ message: DirectMessage }>(`/dm/${encodeURIComponent(otherUid)}/messages`, { body: msg }),
  likeMessage: (id: number) => apiFetch<{ liked: boolean }>(`/dm/messages/${id}/like`, { body: {} }),
  markConversationRead: (otherUid: string) =>
    apiFetch(`/dm/${encodeURIComponent(otherUid)}/read`, { body: {} }),

  liveList: () => apiFetch<{ streams: LiveStream[] }>('/live'),
  startLive: (title: string) => apiFetch<{ stream: LiveStream }>('/live', { body: { title } }),
  endLive: (id: string) =>
    apiFetch<{ stream: LiveStream; summary: { comments: number; totalViewers: number } }>(
      `/live/${encodeURIComponent(id)}/end`,
      { body: {} },
    ),
  liveFrame: (id: string, frame: string) =>
    apiFetch(`/live/${encodeURIComponent(id)}/frame`, { body: { frame } }),
  liveState: (id: string, after: number, frameAt: number) =>
    apiFetch<{ stream: LiveStream; events: LiveEvent[]; frame: string | null; frameAt: number }>(
      `/live/${encodeURIComponent(id)}/state?after=${after}&frameAt=${frameAt}`,
    ),
  liveEvent: (id: string, event: { kind: LiveEvent['kind']; body?: string; giftId?: string; count?: number }) =>
    apiFetch<{ event: LiveEvent }>(`/live/${encodeURIComponent(id)}/events`, { body: event }),

  pushKey: () => apiFetch<{ publicKey: string }>('/push/key'),
  pushSubscribe: (sub: PushSubscriptionJSON) => apiFetch('/push/subscribe', { body: sub }),
  pushUnsubscribe: () => apiFetch('/push/unsubscribe', { body: {} }),
  pushTest: () => apiFetch('/push/test', { body: {} }),
};

// ---------------------------------------------------------------------------
// Chunked media upload (videos up to 120 MB, images up to 10 MB)
// ---------------------------------------------------------------------------

export async function uploadMedia(
  file: Blob,
  kind: 'video' | 'image',
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const contentType = file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg');
  const { id, chunkSize, chunks } = await apiFetch<{ id: string; chunkSize: number; chunks: number }>(
    '/media/uploads',
    { body: { kind, contentType, size: file.size } },
  );
  let done = 0;
  onProgress?.(0);
  const queue = Array.from({ length: chunks }, (_, i) => i);
  const worker = async () => {
    while (queue.length > 0) {
      const n = queue.shift()!;
      const part = file.slice(n * chunkSize, Math.min(file.size, (n + 1) * chunkSize));
      let attempt = 0;
      // Retry flaky mobile connections a few times per chunk.
      for (;;) {
        try {
          await apiFetch(`/media/uploads/${id}/${n}`, { method: 'PUT', raw: part });
          break;
        } catch (err) {
          attempt += 1;
          if (attempt >= 3) throw err;
          await new Promise((r) => setTimeout(r, 800 * attempt));
        }
      }
      done += 1;
      onProgress?.(done / chunks);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, chunks) }, worker));
  const { url } = await apiFetch<{ url: string }>(`/media/uploads/${id}/complete`, { body: {} });
  return url;
}
