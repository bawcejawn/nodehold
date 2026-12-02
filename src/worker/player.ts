import {
  RAIDS_PER_PERIOD,
  accrueCore,
  advanceStreak,
  beaconBoostBp,
  combinedBoostBp,
  coreEarned,
  consumedCoreMs,
  consumedPulseMs,
  generatorCorePerHour,
  periodId,
  producerBoostBp,
  pulseEarned,
  vaultCapacity,
  forkCoreBp,
} from '../game';

export interface PlayerRow {
  id: string;
  display_name: string;
  guest_key_hash: string | null;
  koinos_address: string | null;
  sector_id: number;
  x: number;
  y: number;
  core: number;
  pulse: number;
  season_pulse: number;
  season_id: string;
  core_updated_at: number;
  pulse_updated_at: number;
  node_core_lvl: number;
  generator_lvl: number;
  vault_lvl: number;
  walls_lvl: number;
  turrets_lvl: number;
  raid_camp_lvl: number;
  pulse_beacon_lvl: number;
  adopted_producer_id: string | null;
  adopted_at: number | null;
  adopted_period_id: string | null;
  shield_ends_at: number;
  newbie_shield_ends_at: number;
  raids_used: number;
  scouts_used: number;
  period_id: string;
  streak: number;
  streak_skips_used_week: number;
  streak_week_id: number;
  streak_shield_tokens: number;
  last_seen_period_id: string | null;
  equipped_skin: string;
  first_defense_win: number;
  first_raid_win: number;
  last_raid_req_at: number;
  last_upgrade_at: number;
  is_bot: number;
  forks: number;
  trophies: number;
  best_trophies: number;
  revision: number;
  eligible_for_prizes: number;
  created_at: number;
}

/** Columns a mutation may change. id, created_at and guest_key_hash are written elsewhere. */
const MUTABLE_COLUMNS = [
  'display_name',
  'koinos_address',
  'core',
  'pulse',
  'season_pulse',
  'season_id',
  'core_updated_at',
  'pulse_updated_at',
  'node_core_lvl',
  'generator_lvl',
  'vault_lvl',
  'walls_lvl',
  'turrets_lvl',
  'raid_camp_lvl',
  'pulse_beacon_lvl',
  'adopted_producer_id',
  'adopted_at',
  'adopted_period_id',
  'shield_ends_at',
  'newbie_shield_ends_at',
  'raids_used',
  'scouts_used',
  'period_id',
  'streak',
  'streak_skips_used_week',
  'streak_week_id',
  'streak_shield_tokens',
  'last_seen_period_id',
  'equipped_skin',
  'first_defense_win',
  'first_raid_win',
  'last_raid_req_at',
  'last_upgrade_at',
  'forks',
  'trophies',
  'best_trophies',
] as const satisfies readonly (keyof PlayerRow)[];

export interface BoostInfo {
  producerVhp: number | null;
  maxVhp: number;
}

export async function loadPlayer(db: D1Database, id: string): Promise<PlayerRow | null> {
  return db.prepare('SELECT * FROM players WHERE id = ?').bind(id).first<PlayerRow>();
}

export async function loadBoost(db: D1Database, producerId: string | null): Promise<BoostInfo> {
  const row = await db
    .prepare(
      'SELECT (SELECT vhp FROM producers_cache WHERE producer_id = ?) AS vhp, (SELECT MAX(vhp) FROM producers_cache) AS max_vhp',
    )
    .bind(producerId ?? '')
    .first<{ vhp: number | null; max_vhp: number | null }>();
  return {
    producerVhp: producerId && row && row.vhp !== null ? row.vhp : null,
    maxVhp: row?.max_vhp ?? 1,
  };
}

export function boostsFor(p: PlayerRow, boost: BoostInfo): { producerBp: number; beaconBp: number; totalBp: number } {
  const producerBp = producerBoostBp(boost.producerVhp, boost.maxVhp);
  const beaconBp = beaconBoostBp(p.pulse_beacon_lvl);
  return { producerBp, beaconBp, totalBp: combinedBoostBp(producerBp, beaconBp) + forkCoreBp(p.forks ?? 0) };
}

export interface MaterializeOptions {
  now: number;
  boost: BoostInfo;
  seasonId: string;
  /** Count this as today's visit for the streak (only on mutations). */
  touch?: boolean;
}

/**
 * Bring a player row up to `now`: accrue idle Core and Pulse, refill the daily
 * raid attempts after the reset, and roll the season counter. Pure: returns a
 * new object. GET routes call this and never save the result.
 */
export function materialize(row: PlayerRow, opts: MaterializeOptions): PlayerRow {
  const { now } = opts;
  const p: PlayerRow = { ...row };

  const { totalBp } = boostsFor(p, opts.boost);
  const rate = generatorCorePerHour(p.generator_lvl);
  const cap = vaultCapacity(p.vault_lvl);
  const coreElapsed = Math.max(0, now - p.core_updated_at);
  const earned = coreEarned(rate, coreElapsed, totalBp);
  const newCore = accrueCore(p.core, earned, cap);
  if (newCore === p.core + earned) {
    // Keep the leftover milliseconds that have not yet produced a whole Core.
    p.core_updated_at = p.core_updated_at + consumedCoreMs(rate, earned, totalBp, coreElapsed);
  } else {
    p.core_updated_at = Math.max(p.core_updated_at, now);
  }
  p.core = newCore;

  const pulseElapsed = Math.max(0, now - p.pulse_updated_at);
  const pulseGain = pulseEarned(p.pulse_beacon_lvl, pulseElapsed);
  p.pulse_updated_at = p.pulse_updated_at + consumedPulseMs(p.pulse_beacon_lvl, pulseGain, pulseElapsed);

  if (p.season_id !== opts.seasonId) {
    p.season_id = opts.seasonId;
    p.season_pulse = 0;
  }
  p.pulse += pulseGain;
  p.season_pulse += pulseGain;

  const pid = periodId(now);
  if (p.period_id !== pid) {
    p.period_id = pid;
    p.raids_used = 0;
    p.scouts_used = 0;
  }

  if (opts.touch) {
    const { state } = advanceStreak(
      {
        streak: p.streak,
        lastSeenPeriodId: p.last_seen_period_id,
        skipsUsedWeek: p.streak_skips_used_week,
        weekId: p.streak_week_id,
        shieldTokens: p.streak_shield_tokens,
      },
      now,
    );
    p.streak = state.streak;
    p.last_seen_period_id = state.lastSeenPeriodId;
    p.streak_skips_used_week = state.skipsUsedWeek;
    p.streak_week_id = state.weekId;
    p.streak_shield_tokens = state.shieldTokens;
  }
  return p;
}

export function raidsLeft(p: PlayerRow): number {
  return Math.max(0, RAIDS_PER_PERIOD - p.raids_used);
}

/** UPDATE that only applies when the revision still matches, and bumps it. */
export function updatePlayerStatement(db: D1Database, before: PlayerRow, after: PlayerRow): D1PreparedStatement {
  const sets = MUTABLE_COLUMNS.map((col) => `${col} = ?`).join(', ');
  const values = MUTABLE_COLUMNS.map((col) => after[col]);
  return db
    .prepare(`UPDATE players SET ${sets}, revision = revision + 1 WHERE id = ? AND revision = ?`)
    .bind(...values, before.id, before.revision);
}

/**
 * A statement that fails (and so rolls back the whole D1 batch) when the
 * statement just before it changed no rows. Used for optimistic locking.
 */
export function guardStatement(db: D1Database): D1PreparedStatement {
  return db.prepare('INSERT INTO _guard (v) SELECT NULL WHERE changes() = 0');
}

export class StaleRevisionError extends Error {
  constructor() {
    super('stale revision');
  }
}

/** Run a batch; turn a guard failure into StaleRevisionError. */
export async function runGuardedBatch(db: D1Database, statements: D1PreparedStatement[]): Promise<D1Result[]> {
  try {
    return await db.batch(statements);
  } catch (err) {
    if (String(err).includes('_guard')) throw new StaleRevisionError();
    throw err;
  }
}
