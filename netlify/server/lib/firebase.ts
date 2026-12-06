import { createRemoteJWKSet, jwtVerify } from 'jose';
import firebaseConfig from '../../../firebase-applet-config.json' with { type: 'json' };

// Firebase ID tokens are verified locally against Google's public signing keys,
// so no service account or secret is needed on the server.
const PROJECT_ID = firebaseConfig.projectId;
const DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

export async function verifyFirebaseToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
    });
    return typeof payload.sub === 'string' && payload.sub.length > 0 ? payload.sub : null;
  } catch {
    return null;
  }
}

type FsValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
};

function decodeFields(fields: Record<string, FsValue> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(fields ?? {})) {
    if (v.stringValue !== undefined) out[key] = v.stringValue;
    else if (v.integerValue !== undefined) out[key] = Number(v.integerValue);
    else if (v.doubleValue !== undefined) out[key] = v.doubleValue;
    else if (v.booleanValue !== undefined) out[key] = v.booleanValue;
    else if (v.timestampValue !== undefined) out[key] = Date.parse(v.timestampValue);
    else out[key] = null;
  }
  return out;
}

/**
 * Reads a Firestore document as the signed-in user (their ID token), so Firestore
 * security rules still apply. Returns null when it does not exist or is not readable.
 */
export async function firestoreGet(
  path: string,
  idToken: string,
): Promise<Record<string, unknown> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${encodeURIComponent(
    DATABASE_ID,
  )}/documents/${path}`;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, FsValue> };
    return decodeFields(json.fields);
  } catch {
    return null;
  }
}

const authorCache = new Map<string, string | null>();

/** Returns the author uid of a Firestore short, or null for starter shorts / unknown ids. */
export async function getShortAuthor(shortId: string, idToken: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(shortId) || shortId.startsWith('starter_')) return null;
  if (authorCache.has(shortId)) return authorCache.get(shortId) ?? null;
  const doc = await firestoreGet(`shorts/${shortId}`, idToken);
  const author = typeof doc?.authorId === 'string' ? doc.authorId : null;
  if (doc) authorCache.set(shortId, author);
  return author;
}
