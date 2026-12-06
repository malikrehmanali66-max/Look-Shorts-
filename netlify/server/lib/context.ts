import { getContext } from '@netlify/server';
import { eq } from 'drizzle-orm';
import type { Context as HonoContext } from 'hono';
import { db, profiles } from '../../../db/index.ts';
import { firestoreGet } from './firebase.ts';

export type AppEnv = { Variables: { uid: string; token: string } };
export type Ctx = HonoContext<AppEnv>;

/** Runs work after the response is sent (falls back to fire-and-forget locally). */
export function background(promise: Promise<unknown>): void {
  try {
    getContext().waitUntil(promise);
  } catch {
    void promise.catch((err) => console.error(err));
  }
}

export function geo(): { country: string | null; countryName: string | null; city: string | null } {
  try {
    const g = getContext().geo;
    return { country: g?.country?.code ?? null, countryName: g?.country?.name ?? null, city: g?.city ?? null };
  } catch {
    return { country: null, countryName: null, city: null };
  }
}

export type ProfileCard = { uid: string; displayName: string; handle: string; avatarUrl: string };

/** Profile card for a uid: database cache first, then Firestore (and refresh the cache). */
export async function getProfileCard(uid: string, token: string, refresh = false): Promise<ProfileCard | null> {
  if (!refresh) {
    const [row] = await db.select().from(profiles).where(eq(profiles.uid, uid));
    if (row) return { uid: row.uid, displayName: row.displayName, handle: row.handle, avatarUrl: row.avatarUrl };
  }
  const doc = await firestoreGet(`users/${uid}`, token);
  if (!doc) return null;
  const card: ProfileCard = {
    uid,
    displayName: String(doc.displayName ?? 'Creator').slice(0, 60),
    handle: String(doc.handle ?? '').slice(0, 32),
    avatarUrl: String(doc.avatarUrl ?? '').slice(0, 512),
  };
  await db
    .insert(profiles)
    .values({ ...card, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: profiles.uid,
      set: { displayName: card.displayName, handle: card.handle, avatarUrl: card.avatarUrl, updatedAt: new Date() },
    });
  return card;
}

export function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
