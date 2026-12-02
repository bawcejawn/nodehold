// Season standings: Signal Rating summed over a season's window, and each player's finish once it ends.
import { type RaidRecord, seasonEndMs, seasonIndex, seasonNumber, seasonSkins, seasonStartMs, seasonTitle, signalRating } from '../game';

/** Signal Rating for each id over [from, to). */
export async function ratingsBetween(db: D1Database, ids: readonly string[], from: number, to: number): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (ids.length === 0) return out;
  const marks = ids.map(() => '?').join(', ');
  const [raids, claims] = await Promise.all([
    db
      .prepare(
        `SELECT attacker_id, defender_id, attack, defense, winner, revenge FROM raids
         WHERE created_at >= ? AND created_at < ? AND (attacker_id IN (${marks}) OR defender_id IN (${marks}))`,
      )
      .bind(from, to, ...ids, ...ids)
      .all<{ attacker_id: string; defender_id: string; attack: number; defense: number; winner: 'attacker' | 'defender'; revenge: number }>(),
    db
      .prepare(
        `SELECT player_id, kind, COUNT(*) AS n FROM world_claims
         WHERE kind IN ('zap', 'bounty') AND at >= ? AND at < ? AND player_id IN (${marks}) GROUP BY player_id, kind`,
      )
      .bind(from, to, ...ids)
      .all<{ player_id: string; kind: string; n: number }>(),
  ]);
  const records: RaidRecord[] = raids.results.map((r) => ({
    attackerId: r.attacker_id,
    defenderId: r.defender_id,
    attack: r.attack,
    defense: r.defense,
    winner: r.winner,
    revenge: r.revenge === 1,
  }));
  for (const id of ids) {
    const count = (kind: string) => claims.results.find((x) => x.player_id === id && x.kind === kind)?.n ?? 0;
    out.set(id, signalRating(records, id, count('zap'), count('bounty')));
  }
  return out;
}

/** Players (not crews) ranked by rating, best first; only ratings above zero place. */
export function seasonRanks(nodes: readonly { id: string; house: boolean }[], ratings: ReadonlyMap<string, number>): Map<string, number> {
  const ranked = nodes
    .filter((n) => !n.house && (ratings.get(n.id) ?? 0) > 0)
    .sort((a, b) => (ratings.get(b.id) ?? 0) - (ratings.get(a.id) ?? 0) || (a.id < b.id ? -1 : 1));
  return new Map(ranked.map((n, i) => [n.id, i + 1]));
}

/**
 * Write your finish for the season that just ended, once, and unlock its base looks.
 * Uses your neighbours as they stand now. Returns the statements to run (empty when already done).
 */
export async function settleLastSeason(
  db: D1Database,
  me: string,
  nodes: readonly { id: string; house: boolean }[],
  now: number,
): Promise<D1PreparedStatement[]> {
  const prev = seasonIndex(now) - 1;
  if (seasonNumber(prev) < 1) return [];
  const done = await db.prepare('SELECT 1 AS x FROM season_results WHERE player_id = ? AND season = ?').bind(me, prev).first();
  if (done) return [];
  const ratings = await ratingsBetween(
    db,
    nodes.map((n) => n.id),
    seasonStartMs(prev),
    seasonEndMs(prev),
  );
  const rank = seasonRanks(nodes, ratings).get(me) ?? 0;
  return [
    db
      .prepare('INSERT OR IGNORE INTO season_results (player_id, season, rank, rating, at) VALUES (?, ?, ?, ?, ?)')
      .bind(me, prev, rank, ratings.get(me) ?? 0, now),
    ...seasonSkins(rank).map((skin) =>
      db.prepare('INSERT OR IGNORE INTO cosmetics (player_id, skin_id, unlocked_at) VALUES (?, ?, ?)').bind(me, skin, now),
    ),
  ];
}

export { seasonTitle };
