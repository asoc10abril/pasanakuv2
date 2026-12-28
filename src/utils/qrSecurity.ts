import { db } from '../db/database';

export interface QrTokenPayload {
  sid: number;
  nro?: number;
  v: number;
  exp: number; // Unix timestamp ms
}

interface RateLimitBucket {
  hits: number[];
  invalidHits: number[];
  blockedUntil: number;
  reason?: 'visits' | 'invalid';
}

const KEY_ID = 'qr-aes-gcm-v1';
const RATE_STORAGE_KEY = 'pasanaku_qr_rate_guard_v1';

// Sliding-window rate limit thresholds (local anti-abuse protection)
const VISIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_VISITS_IN_WINDOW = 15;
const VISIT_BLOCK_MS = 5 * 60 * 1000; // 5-minute cooldown

const INVALID_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_INVALID_ATTEMPTS = 5;
const INVALID_BLOCK_MS = 10 * 60 * 1000; // 10-minute cooldown

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(value)) return null;
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  try {
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function isSafeImageDataUrl(value?: string | null): value is string {
  if (!value || typeof value !== 'string') return false;
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

async function getOrCreateQrKey(): Promise<CryptoKey> {
  const existing = await db.securityKeys.get(KEY_ID);
  if (existing?.cryptoKey) return existing.cryptoKey;

  // Non-extractable 256-bit AES-GCM key persisted safely inside IndexedDB
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  await db.securityKeys.put({ key: KEY_ID, cryptoKey: key });
  return key;
}

export async function createEncryptedQrToken(
  sesionId: number,
  options?: { numero?: number; version?: number; ttlDays?: number },
): Promise<string> {
  const key = await getOrCreateQrKey();
  const ttlDays = options?.ttlDays ?? 7;
  const payload: QrTokenPayload = {
    sid: sesionId,
    nro: options?.numero,
    v: options?.version ?? 1,
    exp: Date.now() + ttlDays * 24 * 60 * 60 * 1000,
  };

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  const cipherBytes = new Uint8Array(cipherBuffer);

  const combined = new Uint8Array(iv.length + cipherBytes.length);
  combined.set(iv, 0);
  combined.set(cipherBytes, iv.length);
  return toBase64Url(combined);
}

export async function decryptQrToken(token: string): Promise<QrTokenPayload | null> {
  if (!token || token.length < 24 || token.length > 512) return null;
  const raw = fromBase64Url(token);
  if (!raw || raw.length <= 12) return null;

  try {
    const key = await db.securityKeys.get(KEY_ID);
    if (!key?.cryptoKey) return null;

    const iv = raw.slice(0, 12);
    const ciphertext = raw.slice(12);
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key.cryptoKey,
      ciphertext,
    );
    const text = new TextDecoder().decode(plainBuffer);
    const parsed = JSON.parse(text) as Partial<QrTokenPayload>;

    if (
      typeof parsed.sid !== 'number' ||
      !Number.isInteger(parsed.sid) ||
      parsed.sid <= 0 ||
      typeof parsed.v !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    if (parsed.nro !== undefined && (typeof parsed.nro !== 'number' || !Number.isInteger(parsed.nro))) {
      return null;
    }

    return {
      sid: parsed.sid,
      nro: parsed.nro,
      v: parsed.v,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function buildProtectedQrUrl(token: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#qr=${encodeURIComponent(token)}`;
}

function readBucket(): RateLimitBucket {
  try {
    const raw = localStorage.getItem(RATE_STORAGE_KEY);
    if (!raw) return { hits: [], invalidHits: [], blockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<RateLimitBucket>;
    return {
      hits: Array.isArray(parsed.hits) ? parsed.hits.filter((n) => typeof n === 'number') : [],
      invalidHits: Array.isArray(parsed.invalidHits)
        ? parsed.invalidHits.filter((n) => typeof n === 'number')
        : [],
      blockedUntil: typeof parsed.blockedUntil === 'number' ? parsed.blockedUntil : 0,
      reason: parsed.reason === 'visits' || parsed.reason === 'invalid' ? parsed.reason : undefined,
    };
  } catch {
    return { hits: [], invalidHits: [], blockedUntil: 0 };
  }
}

function writeBucket(bucket: RateLimitBucket): void {
  try {
    localStorage.setItem(RATE_STORAGE_KEY, JSON.stringify(bucket));
  } catch {
    // Ignore storage quota errors
  }
}

export function checkQrRateLimit(): {
  allowed: boolean;
  retryAfterSec: number;
  remainingVisits: number;
  reason?: 'visits' | 'invalid';
} {
  const now = Date.now();
  const bucket = readBucket();
  bucket.hits = bucket.hits.filter((t) => now - t < VISIT_WINDOW_MS);
  bucket.invalidHits = bucket.invalidHits.filter((t) => now - t < INVALID_WINDOW_MS);

  if (bucket.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((bucket.blockedUntil - now) / 1000),
      remainingVisits: 0,
      reason: bucket.reason ?? 'visits',
    };
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    remainingVisits: Math.max(0, MAX_VISITS_IN_WINDOW - bucket.hits.length),
  };
}

export function recordQrVisit(): {
  allowed: boolean;
  retryAfterSec: number;
  remainingVisits: number;
  reason?: 'visits' | 'invalid';
} {
  const now = Date.now();
  const bucket = readBucket();
  bucket.hits = bucket.hits.filter((t) => now - t < VISIT_WINDOW_MS);
  bucket.invalidHits = bucket.invalidHits.filter((t) => now - t < INVALID_WINDOW_MS);

  if (bucket.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((bucket.blockedUntil - now) / 1000),
      remainingVisits: 0,
      reason: bucket.reason ?? 'visits',
    };
  }

  bucket.hits.push(now);
  if (bucket.hits.length > MAX_VISITS_IN_WINDOW) {
    bucket.blockedUntil = now + VISIT_BLOCK_MS;
    bucket.reason = 'visits';
    writeBucket(bucket);
    return {
      allowed: false,
      retryAfterSec: Math.ceil(VISIT_BLOCK_MS / 1000),
      remainingVisits: 0,
      reason: 'visits',
    };
  }

  writeBucket(bucket);
  return {
    allowed: true,
    retryAfterSec: 0,
    remainingVisits: Math.max(0, MAX_VISITS_IN_WINDOW - bucket.hits.length),
  };
}

export function recordInvalidQrAttempt(): {
  blocked: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  const bucket = readBucket();
  bucket.invalidHits = bucket.invalidHits.filter((t) => now - t < INVALID_WINDOW_MS);
  bucket.invalidHits.push(now);

  if (bucket.invalidHits.length >= MAX_INVALID_ATTEMPTS) {
    bucket.blockedUntil = now + INVALID_BLOCK_MS;
    bucket.reason = 'invalid';
    writeBucket(bucket);
    return { blocked: true, retryAfterSec: Math.ceil(INVALID_BLOCK_MS / 1000) };
  }

  writeBucket(bucket);
  return { blocked: false, retryAfterSec: 0 };
}

export const QR_RATE_LIMIT_INFO = {
  maxVisits: MAX_VISITS_IN_WINDOW,
  windowMinutes: VISIT_WINDOW_MS / 60000,
  blockMinutes: VISIT_BLOCK_MS / 60000,
  maxInvalid: MAX_INVALID_ATTEMPTS,
};
