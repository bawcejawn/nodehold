import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { ApiError, readJson } from '../common';
import { randomId, sha256Hex, signToken, verifyToken } from '../crypto';
import type { AppEnv } from '../env';
import { seasonId } from '../flags';
import { clearSession, readSession, requireSecret, writeSession } from '../session';
import { challengeMessage, isValidAddress, shortAddress, verifyKoinosSignature } from '../wallet';
import { createPlayer } from '../world';

const CHALLENGE_COOKIE = 'nh_wallet_challenge';
const CHALLENGE_MS = 5 * 60_000;

interface Challenge {
  address: string;
  nonce: string;
  issued: string;
  exp: number;
}

export const auth = new Hono<AppEnv>();

/** Create a guest base, or resume the one this browser already has. */
auth.post('/guest', async (c) => {
  const existing = await readSession(c);
  if (existing) return c.json({ ok: true, resumed: true });
  const guestKey = randomId(24);
  const id = await createPlayer(c.env.DB, c.var.now, {
    guestKeyHash: await sha256Hex(guestKey),
    koinosAddress: null,
    seasonId: seasonId(c.env),
  });
  await writeSession(c, id, guestKey);
  return c.json({ ok: true, resumed: false });
});

auth.post('/logout', (c) => {
  clearSession(c);
  return c.json({ ok: true });
});

/** Step 1 of wallet sign-in: get a one-time message to sign in the wallet. */
auth.post('/wallet/challenge', async (c) => {
  const body = await readJson(c);
  if (!isValidAddress(body.address)) throw new ApiError(400, 'bad_address', 'That does not look like a Koinos address.');
  const challenge: Challenge = {
    address: body.address,
    nonce: randomId(16),
    issued: new Date(c.var.now).toISOString(),
    exp: c.var.now + CHALLENGE_MS,
  };
  setCookie(c, CHALLENGE_COOKIE, await signToken(challenge, requireSecret(c)), {
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    path: '/api/auth/wallet',
    maxAge: CHALLENGE_MS / 1000,
  });
  return c.json({ message: challengeMessage(challenge.address, challenge.nonce, challenge.issued) });
});

/**
 * Step 2: send back the signature. If this wallet already has a base, sign in to
 * it. Otherwise save the current guest base to this wallet, or start a new base.
 */
auth.post('/wallet/verify', async (c) => {
  const body = await readJson(c);
  const challenge = await verifyToken<Challenge>(getCookie(c, CHALLENGE_COOKIE), requireSecret(c));
  deleteCookie(c, CHALLENGE_COOKIE, { path: '/api/auth/wallet', secure: true });
  if (!challenge || challenge.exp < c.var.now || challenge.address !== body.address) {
    throw new ApiError(400, 'challenge_expired', 'The sign-in request expired. Please try again.');
  }
  if (typeof body.signature !== 'string') throw new ApiError(400, 'bad_signature', 'Missing signature.');
  const message = challengeMessage(challenge.address, challenge.nonce, challenge.issued);
  if (!verifyKoinosSignature(message, body.signature, challenge.address)) {
    throw new ApiError(400, 'bad_signature', 'The wallet signature did not match. Nothing was changed.');
  }
  const address = challenge.address;
  const db = c.env.DB;

  const owner = await db.prepare('SELECT id FROM players WHERE koinos_address = ?').bind(address).first<{ id: string }>();
  if (owner) {
    await writeSession(c, owner.id);
    return c.json({ ok: true, outcome: 'signed_in', wallet: shortAddress(address) });
  }

  const current = await readSession(c);
  if (current) {
    const res = await db
      .prepare('UPDATE players SET koinos_address = ?, revision = revision + 1 WHERE id = ? AND koinos_address IS NULL')
      .bind(address, current)
      .run();
    if (res.meta.changes === 1) {
      await writeSession(c, current);
      return c.json({ ok: true, outcome: 'linked', wallet: shortAddress(address) });
    }
    throw new ApiError(409, 'already_linked', 'This base is already saved to a different wallet.');
  }

  const id = await createPlayer(db, c.var.now, { guestKeyHash: null, koinosAddress: address, seasonId: seasonId(c.env) });
  await writeSession(c, id);
  return c.json({ ok: true, outcome: 'created', wallet: shortAddress(address) });
});
