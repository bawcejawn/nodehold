// Node Index: every unit you have found, Prime forms, and a one-time reward per full page.
import { Hono } from 'hono';
import {
  INDEX_PAGES,
  UNITS,
  type UnitKind,
  fitIntoVault,
  isIndexPage,
  isUnitKind,
  nextPrime,
  pageProgress,
  periodDay,
  vaultCapacity,
} from '../../game';
import { ApiError, checkRevision, loadLive, readJson } from '../common';
import type { AppEnv } from '../env';
import { StaleRevisionError, guardStatement, runGuardedBatch, updatePlayerStatement } from '../player';
import { loadUnits } from '../power';

export const collection = new Hono<AppEnv>();

export async function loadPrimes(db: D1Database, playerId: string): Promise<Set<UnitKind>> {
  const res = await db.prepare('SELECT kind FROM unit_primes WHERE player_id = ?').bind(playerId).all<{ kind: string }>();
  return new Set(res.results.map((r) => r.kind).filter(isUnitKind));
}

export async function loadClaims(db: D1Database, playerId: string): Promise<Set<string>> {
  const res = await db.prepare('SELECT page FROM index_claims WHERE player_id = ?').bind(playerId).all<{ page: string }>();
  return new Set(res.results.map((r) => r.page));
}

/** GET /api/index: your pages, what is found, and when the next Prime stray shows up. */
collection.get('/index', async (c) => {
  const db = c.env.DB;
  const { live } = await loadLive(c);
  const [units, primes, claims] = await Promise.all([loadUnits(db, live.id), loadPrimes(db, live.id), loadClaims(db, live.id)]);
  const owned = new Set(units.map((u) => u.kind));
  const pages = INDEX_PAGES.map((p) => ({
    id: p.id,
    name: p.name,
    prime: p.prime,
    core: p.core,
    title: p.title,
    claimed: claims.has(p.id),
    ...pageProgress(p, owned, primes),
    entries: p.kinds.map((k) => ({ kind: k, name: UNITS[k].name, role: UNITS[k].role, found: p.prime ? primes.has(k) : owned.has(k) })),
  }));
  const next = nextPrime(periodDay(live.period_id));
  return c.json({
    pages,
    found: owned.size + primes.size,
    total: INDEX_PAGES.reduce((s, p) => s + p.kinds.length, 0),
    titles: INDEX_PAGES.filter((p) => claims.has(p.id)).map((p) => p.title),
    nextPrime: next ? { inDays: next.inDays, kind: next.kind, name: UNITS[next.kind].name, zone: next.index + 1 } : null,
  });
});

/** POST /api/index/:page/claim { revision }: a full page pays its Core once and gives its title. */
collection.post('/index/:page/claim', async (c) => {
  const id = c.req.param('page');
  if (!isIndexPage(id)) throw new ApiError(404, 'no_page', 'There is no page like that.');
  const page = INDEX_PAGES.find((p) => p.id === id)!;
  const body = await readJson(c);
  const db = c.env.DB;
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, false);
  const [units, primes] = await Promise.all([loadUnits(db, live.id), loadPrimes(db, live.id)]);
  if (!pageProgress(page, new Set(units.map((u) => u.kind)), primes).full) throw new ApiError(400, 'not_full', 'Fill every spot on this page first.');
  const after = { ...live, core: fitIntoVault(live.core, page.core, vaultCapacity(live.vault_lvl)) };
  try {
    await runGuardedBatch(db, [
      db.prepare('INSERT INTO index_claims (player_id, page, at) VALUES (?, ?, ?)').bind(live.id, id, c.var.now),
      updatePlayerStatement(db, row, after),
      guardStatement(db),
    ]);
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw new ApiError(400, 'claimed', 'You already took this reward.');
    if (err instanceof StaleRevisionError) throw new ApiError(409, 'stale', 'That changed in another tab. Please try again.');
    throw err;
  }
  return c.json({ ok: true, core: page.core, coreKept: after.core - live.core, title: page.title, revision: row.revision + 1 });
});
