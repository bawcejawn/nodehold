// Reasons to come back: the Daily Star Bonus and long-term achievements. Fixed rewards, paid by the game.
import { Hono } from 'hono';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_REWARDS,
  STAR_BONUS_GOAL,
  type AchievementId,
  achievementKey,
  claimedTiers,
  fitIntoVault,
  isAchievementId,
  periodDay,
  starBonusReward,
  vaultCapacity,
} from '../../game';
import { ApiError, loadLive } from '../common';
import type { AppEnv } from '../env';
import { type PlayerRow, StaleRevisionError, guardStatement, runGuardedBatch, updatePlayerStatement } from '../player';

export const goals = new Hono<AppEnv>();

export async function starsToday(db: D1Database, p: PlayerRow): Promise<{ stars: number; claimed: boolean }> {
  const [sum, claim] = await Promise.all([
    db
      .prepare('SELECT COALESCE(SUM(stars), 0) AS n FROM raids WHERE attacker_id = ? AND period_id = ?')
      .bind(p.id, p.period_id)
      .first<{ n: number }>(),
    db
      .prepare("SELECT 1 AS x FROM world_claims WHERE player_id = ? AND day = ? AND kind = 'starbonus' AND key = 'day'")
      .bind(p.id, periodDay(p.period_id))
      .first(),
  ]);
  return { stars: sum?.n ?? 0, claimed: Boolean(claim) };
}

function pay(p: PlayerRow, core: number, pulse: number): { after: PlayerRow; kept: number } {
  const after = { ...p };
  after.core = fitIntoVault(p.core, core, vaultCapacity(p.vault_lvl));
  after.pulse += pulse;
  after.season_pulse += pulse;
  return { after, kept: after.core - p.core };
}

/** POST /api/stars/bonus: claim today's Star Bonus once you have won 5 stars. */
goals.post('/stars/bonus', async (c) => {
  const db = c.env.DB;
  const { row, live } = await loadLive(c, true);
  const today = await starsToday(db, live);
  if (today.claimed) throw new ApiError(400, 'claimed', 'You already took today’s Star Bonus. It comes back after the daily reset.');
  if (today.stars < STAR_BONUS_GOAL) throw new ApiError(400, 'not_yet', `Win ${STAR_BONUS_GOAL - today.stars} more stars first.`);
  const reward = starBonusReward(live.node_core_lvl);
  const { after, kept } = pay(live, reward.core, reward.pulse);
  try {
    await runGuardedBatch(db, [
      updatePlayerStatement(db, row, after),
      guardStatement(db),
      db
        .prepare("INSERT INTO world_claims (player_id, day, kind, key, at) VALUES (?, ?, 'starbonus', 'day', ?)")
        .bind(live.id, periodDay(live.period_id), c.var.now),
    ]);
  } catch (err) {
    if (err instanceof StaleRevisionError || String(err).includes('UNIQUE')) throw new ApiError(409, 'stale', 'Please try again.');
    throw err;
  }
  return c.json({ ok: true, core: kept, pulse: reward.pulse, revision: row.revision + 1 });
});

async function progressOf(db: D1Database, p: PlayerRow): Promise<Record<AchievementId, number>> {
  const [att, def, units] = await Promise.all([
    db
      .prepare('SELECT COALESCE(SUM(stars), 0) AS stars, COALESCE(SUM(CASE WHEN stars = 3 THEN 1 ELSE 0 END), 0) AS perfect FROM raids WHERE attacker_id = ?')
      .bind(p.id)
      .first<{ stars: number; perfect: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM raids WHERE defender_id = ? AND winner = 'defender'").bind(p.id).first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM units WHERE player_id = ?').bind(p.id).first<{ n: number }>(),
  ]);
  return {
    stars: att?.stars ?? 0,
    perfect: att?.perfect ?? 0,
    defense: def?.n ?? 0,
    nodecore: (p.forks ?? 0) > 0 ? 8 : p.node_core_lvl,
    league: Math.max(p.best_trophies ?? 0, p.trophies ?? 0),
    squad: units?.n ?? 0,
  };
}

async function claimedKeys(db: D1Database, id: string): Promise<Set<string>> {
  const res = await db.prepare("SELECT key FROM milestones WHERE player_id = ? AND key LIKE 'ach:%'").bind(id).all<{ key: string }>();
  return new Set(res.results.map((r) => r.key));
}

/** GET /api/achievements: every achievement with progress and the next tier. Never writes. */
goals.get('/achievements', async (c) => {
  const db = c.env.DB;
  const { live } = await loadLive(c);
  const [progress, keys] = await Promise.all([progressOf(db, live), claimedKeys(db, live.id)]);
  return c.json({
    achievements: ACHIEVEMENTS.map((a) => {
      const tier = claimedTiers(a.id, keys);
      const goal = tier < 3 ? a.goals[tier]! : a.goals[2];
      return {
        id: a.id,
        name: a.name,
        text: a.text.replace('{goal}', goal.toLocaleString('en-US')),
        tier,
        goal,
        progress: progress[a.id],
        ready: tier < 3 && progress[a.id] >= goal,
        reward: tier < 3 ? ACHIEVEMENT_REWARDS[tier] : null,
      };
    }),
  });
});

/** POST /api/achievements/:id/claim: take the reward for the next finished tier. */
goals.post('/achievements/:id/claim', async (c) => {
  const id = c.req.param('id');
  if (!isAchievementId(id)) throw new ApiError(404, 'no_achievement', 'There is no achievement like that.');
  const db = c.env.DB;
  const { row, live } = await loadLive(c, true);
  const [progress, keys] = await Promise.all([progressOf(db, live), claimedKeys(db, live.id)]);
  const def = ACHIEVEMENTS.find((a) => a.id === id)!;
  const tier = claimedTiers(id, keys);
  if (tier >= 3) throw new ApiError(400, 'done', 'You finished this achievement.');
  if (progress[id] < def.goals[tier]!) throw new ApiError(400, 'not_yet', 'Not finished yet.');
  const reward = ACHIEVEMENT_REWARDS[tier]!;
  const { after, kept } = pay(live, reward.core, reward.pulse);
  try {
    await runGuardedBatch(db, [
      updatePlayerStatement(db, row, after),
      guardStatement(db),
      db.prepare('INSERT INTO milestones (player_id, key, at) VALUES (?, ?, ?)').bind(live.id, achievementKey(id, tier), c.var.now),
    ]);
  } catch (err) {
    if (err instanceof StaleRevisionError || String(err).includes('UNIQUE')) throw new ApiError(409, 'stale', 'Please try again.');
    throw err;
  }
  return c.json({ ok: true, tier: tier + 1, core: kept, pulse: reward.pulse, revision: row.revision + 1 });
});
