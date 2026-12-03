import type { Context } from 'hono';
import { SCOUT_MOVES_PER_PERIOD, earnedSkins, nextResetAt, periodId } from '../game';
import type { AppEnv } from './env';
import { seasonId } from './flags';
import { finishBuilds } from './builds';
import { type BoostInfo, type PlayerRow, loadBoost, loadPlayer, materialize } from './player';

export class ApiError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 429 | 500 | 501,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export async function readJson(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  try {
    const body = (await c.req.json()) as unknown;
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export interface Loaded {
  row: PlayerRow;
  live: PlayerRow;
  boost: BoostInfo;
}

/** Load the signed-in player and bring them up to now (no write). */
export async function loadLive(c: Context<AppEnv>, touch = false): Promise<Loaded> {
  const stored = await loadPlayer(c.env.DB, c.var.playerId);
  if (!stored) throw new ApiError(401, 'signed_out', 'Your session ended. Tap Play free to start again.');
  const boost = await loadBoost(c.env.DB, stored.adopted_producer_id);
  const row = await finishBuilds(c.env.DB, stored, boost, c.var.now, seasonId(c.env));
  const live = materialize(row, { now: c.var.now, boost, seasonId: seasonId(c.env), touch });
  return { row, live, boost };
}

export function checkRevision(body: Record<string, unknown>, row: PlayerRow, required: boolean): void {
  const rev = body.revision;
  if (rev === undefined || rev === null) {
    if (required) throw new ApiError(400, 'revision_required', 'Please refresh and try again.');
    return;
  }
  if (rev !== row.revision) {
    throw new ApiError(409, 'stale', 'Your base just changed (a build finished or a raid landed). Please try again.');
  }
}

export interface ScoutRow {
  player_id: string;
  sector_id: number;
  x: number;
  y: number;
  moves_used: number;
  period_id: string;
}

export async function loadScout(db: D1Database, p: PlayerRow, now: number): Promise<ScoutRow> {
  const row = await db.prepare('SELECT * FROM scouts WHERE player_id = ?').bind(p.id).first<ScoutRow>();
  const pid = periodId(now);
  const scout: ScoutRow = row ?? { player_id: p.id, sector_id: p.sector_id, x: p.x, y: p.y, moves_used: 0, period_id: pid };
  if (scout.period_id !== pid) return { ...scout, moves_used: 0, period_id: pid };
  return scout;
}

export function scoutMovesLeft(s: ScoutRow): number {
  return Math.max(0, SCOUT_MOVES_PER_PERIOD - s.moves_used);
}

/** INSERT OR IGNORE statements for any free skins this player has now earned. */
export function unlockStatements(db: D1Database, p: PlayerRow, now: number): D1PreparedStatement[] {
  return earnedSkins({
    streak: p.streak,
    nodeCoreLevel: p.node_core_lvl,
    firstDefenseWin: p.first_defense_win === 1,
    firstRaidWin: p.first_raid_win === 1,
  }).map((skin) =>
    db.prepare('INSERT OR IGNORE INTO cosmetics (player_id, skin_id, unlocked_at) VALUES (?, ?, ?)').bind(p.id, skin, now),
  );
}

export function activeShieldEndsAt(p: PlayerRow, now: number): number | null {
  const end = Math.max(p.shield_ends_at, p.newbie_shield_ends_at);
  return end > now ? end : null;
}

export function resetInfo(now: number): { resetAt: number; periodId: string } {
  return { resetAt: nextResetAt(now), periodId: periodId(now) };
}
