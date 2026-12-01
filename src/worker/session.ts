import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { sha256Hex, signToken, verifyToken } from './crypto';
import type { AppEnv } from './env';

export const SESSION_COOKIE = 'nh_session';
const SESSION_MAX_AGE_S = 365 * 24 * 3600;

interface SessionPayload {
  pid: string;
  /** Guest key. Its hash must match players.guest_key_hash for guest sessions. */
  gk?: string;
  exp: number;
}

export class MissingSecretError extends Error {
  constructor() {
    super('SESSION_SECRET is not set. Create .dev.vars from .dev.vars.example (see README).');
  }
}

export function requireSecret(c: Context<AppEnv>): string {
  const secret = c.env.SESSION_SECRET;
  if (!secret || secret.length < 16) throw new MissingSecretError();
  return secret;
}

export async function writeSession(c: Context<AppEnv>, playerId: string, guestKey?: string): Promise<void> {
  const secret = requireSecret(c);
  const payload: SessionPayload = { pid: playerId, exp: Date.now() + SESSION_MAX_AGE_S * 1000 };
  if (guestKey) payload.gk = guestKey;
  setCookie(c, SESSION_COOKIE, await signToken(payload, secret), {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_S,
  });
}

export function clearSession(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true });
}

/** Returns the signed-in player id, or null. Checks the guest key against the database. */
export async function readSession(c: Context<AppEnv>): Promise<string | null> {
  const secret = requireSecret(c);
  const payload = await verifyToken<SessionPayload>(getCookie(c, SESSION_COOKIE), secret);
  if (!payload || typeof payload.pid !== 'string' || payload.exp < Date.now()) return null;
  const row = await c.env.DB.prepare('SELECT guest_key_hash, koinos_address FROM players WHERE id = ?')
    .bind(payload.pid)
    .first<{ guest_key_hash: string | null; koinos_address: string | null }>();
  if (!row) return null;
  if (payload.gk) {
    if (!row.guest_key_hash || (await sha256Hex(payload.gk)) !== row.guest_key_hash) return null;
  } else if (!row.koinos_address) {
    return null; // only wallet-linked players may hold a session without a guest key
  }
  return payload.pid;
}
