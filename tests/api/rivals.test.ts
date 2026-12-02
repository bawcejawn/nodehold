import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WANTED_SIGNAL_POINTS, seasonEndMs, seasonIndex, seasonStartMs, wantedBounty } from '../../src/game';
import { type LocalApi, startLocalApi } from '../support/local-api';

let api: LocalApi;
beforeAll(async () => {
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.dispose();
});

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<{ player: { id: string } }>('GET', '/api/me')).body;
  return { client, id: me.player.id };
}

let k = 0;
const key = () => `rivals-${Date.now()}-${k++}`;

/** A fresh sector with you at (10,10) and the given neighbours at (10 + dx, 10). */
async function sector(n: number) {
  const me = await guest();
  const s = 800000 + Math.floor(Math.random() * 90000);
  await api.db.prepare('UPDATE players SET sector_id = ?, x = 10, y = 10, newbie_shield_ends_at = 0 WHERE id = ?').bind(s, me.id).run();
  const others: string[] = [];
  for (let i = 1; i <= n; i++) {
    const o = await guest();
    await api.db.prepare('UPDATE players SET sector_id = ?, x = ?, y = 10, newbie_shield_ends_at = 0 WHERE id = ?').bind(s, 10 + i, o.id).run();
    others.push(o.id);
  }
  return { me, others };
}

interface RN {
  id: string;
  isYou: boolean;
  strength: number;
  rating: number | null;
  raidedYouThisWeek: number;
  revengeRaidId: string | null;
  at: { x: number; y: number } | null;
}
interface RR {
  weekEndsAt: number;
  you: { strengthRank: number; weekRank: number; rating: number; strength: number };
  byStrength: RN[];
  ladder: (RN & { weekRank: number; title: string | null })[];
}

describe('rivals', () => {
  it('ranks you and your neighbours by Strength, with plot positions', async () => {
    const { me, others } = await sector(2);
    await api.db.prepare('UPDATE players SET raid_camp_lvl = 6 WHERE id = ?').bind(others[1]).run();
    const r = await me.client.call<RR>('GET', '/api/rivals');
    expect(r.status).toBe(200);
    expect(r.body.byStrength).toHaveLength(3);
    expect(r.body.byStrength[0]!.id).toBe(others[1]);
    expect(r.body.byStrength.find((x) => x.isYou)!.at).toBeNull();
    expect(r.body.byStrength.find((x) => x.id === others[0])!.at).not.toBeNull();
    expect(r.body.you.strengthRank).toBeGreaterThan(1);
    expect(r.body.weekEndsAt).toBeGreaterThan(Date.now() - 1);
    expect(JSON.stringify(r.body)).not.toMatch(/"core"/);
  });

  it('a raid moves the weekly Signal Rating and gives the top player a title', async () => {
    const { me, others } = await sector(1);
    await api.db.prepare('UPDATE players SET raid_camp_lvl = 8 WHERE id = ?').bind(me.id).run();
    const raid = await me.client.call<{ report: { winner: string } }>('POST', '/api/raids', { defenderId: others[0], stance: 'strike', idempotencyKey: key() });
    expect(raid.status).toBe(200);
    expect(raid.body.report.winner).toBe('attacker');
    const r = (await me.client.call<RR>('GET', '/api/rivals')).body;
    expect(r.you.rating).toBeGreaterThan(0);
    expect(r.you.weekRank).toBe(1);
    expect(r.ladder[0]!.isYou).toBe(true);
    expect(r.ladder[0]!.title).toBe('Sector Prime');
  });

  it('the node with the most raid wins this week is Wanted, and beating it pays a bounty', async () => {
    const { me, others } = await sector(2);
    const [bandit, victim] = others as [string, string];
    const period = (await api.db.prepare('SELECT period_id FROM players WHERE id = ?').bind(me.id).first<{ period_id: string }>())!.period_id;
    for (let i = 0; i < 2; i++) {
      await api.db
        .prepare(
          `INSERT INTO raids (id, attacker_id, defender_id, stance, revenge, revenge_for_raid_id, idempotency_key, period_id,
             attack, defense, winner, loot_core, loot_pulse, defense_reward_core, defender_shield_ends_at, created_at)
           VALUES (?, ?, ?, 'strike', 0, NULL, ?, ?, 100, 50, 'attacker', 10, 0, 0, 0, ?)`,
        )
        .bind(`wanted-${key()}`, bandit, victim, key(), period, Date.now() - 1000)
        .run();
    }
    const before = (await me.client.call<RR & { wanted: RN | null; wantedBounty: number }>('GET', '/api/rivals')).body;
    expect(before.wanted?.id).toBe(bandit);
    const bases = (await me.client.call<{ bases: { id: string; wanted?: boolean }[] }>('GET', '/api/world/bases')).body;
    expect(bases.bases.find((b) => b.id === bandit)?.wanted).toBe(true);
    await api.db.prepare('UPDATE players SET raid_camp_lvl = 8, core = 0, vault_lvl = 6 WHERE id = ?').bind(me.id).run();
    const raid = await me.client.call<{ report: { winner: string }; bounty: number }>('POST', '/api/raids', { defenderId: bandit, stance: 'strike', idempotencyKey: key() });
    expect(raid.status).toBe(200);
    expect(raid.body.report.winner).toBe('attacker');
    expect(raid.body.bounty).toBe(wantedBounty(1));
    const after = (await me.client.call<RR>('GET', '/api/rivals')).body;
    expect(after.you.rating).toBeGreaterThanOrEqual(WANTED_SIGNAL_POINTS);
  });

  it('a season ranks players on Signal Rating and the finish is written once with its base look', async () => {
    const { me, others } = await sector(1);
    const r = (await me.client.call<RR & { season: { number: number; ladder: { id: string; seasonRating: number }[] } }>('GET', '/api/rivals')).body;
    expect(r.season.number).toBeGreaterThanOrEqual(1);
    expect(r.season.ladder).toHaveLength(2);
    const { settleLastSeason } = await import('../../src/worker/seasons');
    const s1 = seasonIndex(Date.UTC(2026, 11, 2));
    // Season 1 is the first: during it there is nothing to settle.
    expect(await settleLastSeason(api.db, me.id, [{ id: me.id, house: false }], seasonStartMs(s1) + 1)).toHaveLength(0);
    // A won raid late in Season 1, then the first visit in Season 2.
    const period = (await api.db.prepare('SELECT period_id FROM players WHERE id = ?').bind(me.id).first<{ period_id: string }>())!.period_id;
    await api.db
      .prepare(
        `INSERT INTO raids (id, attacker_id, defender_id, stance, revenge, revenge_for_raid_id, idempotency_key, period_id,
           attack, defense, winner, loot_core, loot_pulse, defense_reward_core, defender_shield_ends_at, created_at)
         VALUES (?, ?, ?, 'strike', 0, NULL, ?, ?, 300, 50, 'attacker', 10, 0, 0, 0, ?)`,
      )
      .bind(`season-${key()}`, me.id, others[0], key(), period, seasonEndMs(s1) - 60_000)
      .run();
    const nodes = [
      { id: me.id, house: false },
      { id: others[0]!, house: false },
    ];
    const inS2 = seasonStartMs(s1 + 1) + 1;
    await api.db.batch(await settleLastSeason(api.db, me.id, nodes, inS2));
    const row = await api.db.prepare('SELECT rank, rating FROM season_results WHERE player_id = ?').bind(me.id).first<{ rank: number; rating: number }>();
    expect(row?.rank).toBe(1);
    expect(row?.rating).toBeGreaterThan(0);
    const skin = await api.db.prepare("SELECT 1 AS x FROM cosmetics WHERE player_id = ? AND skin_id = 'season_crown'").bind(me.id).first();
    expect(skin).not.toBeNull();
    // Written once.
    expect(await settleLastSeason(api.db, me.id, nodes, inS2)).toHaveLength(0);
  });
});
