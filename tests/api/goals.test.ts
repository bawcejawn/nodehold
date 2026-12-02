import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Drop } from '../../src/game';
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

async function pair(defLevel: number, attLevel: number) {
  const a = await guest();
  const d = await guest();
  const s = 800000 + Math.floor(Math.random() * 90000);
  const lv = (L: number) =>
    `node_core_lvl = ${L}, generator_lvl = ${L}, vault_lvl = ${L}, walls_lvl = ${L}, turrets_lvl = ${L}, raid_camp_lvl = ${L}, pulse_beacon_lvl = ${L}`;
  await api.db.batch([
    api.db.prepare(`UPDATE players SET sector_id = ?, x = 10, y = 10, newbie_shield_ends_at = 0, ${lv(attLevel)} WHERE id = ?`).bind(s, a.id),
    api.db.prepare(`UPDATE players SET sector_id = ?, x = 11, y = 10, newbie_shield_ends_at = 0, core = 5000, trophies = 120, ${lv(defLevel)} WHERE id = ?`).bind(s, d.id),
  ]);
  return { a, d };
}

let k = 0;
const key = () => `goals-${Date.now()}-${k++}`;

interface Me {
  starBonus: { stars: number; goal: number; claimed: boolean; reward: { core: number } };
  league: { trophies: number; name: string };
}

describe('trophies, star bonus and achievements', () => {
  it('a big win moves trophies from the defender to the attacker and counts toward the Star Bonus', async () => {
    const { a, d } = await pair(2, 6);
    await api.db.prepare('UPDATE players SET node_core_lvl = 4 WHERE id = ?').bind(d.id).run();
    await api.db.prepare("INSERT INTO army (player_id, strike, siege, swarm, queue) VALUES (?, 10, 4, 20, '[]')").bind(a.id).run();
    const drops: Drop[] = [
      { kind: 'siege', x: -1, y: 3, n: 4 },
      { kind: 'strike', x: -1, y: 2, n: 10 },
      { kind: 'swarm', x: 3, y: 7, n: 20 },
    ];
    const res = await a.client.call<{ report: { stars: number; trophies: number } }>('POST', '/api/raids', { defenderId: d.id, drops, idempotencyKey: key() });
    expect(res.body.report.stars).toBe(3);
    expect(res.body.report.trophies).toBeGreaterThan(20);
    const me = (await a.client.call<Me>('GET', '/api/me')).body;
    expect(me.league.trophies).toBe(res.body.report.trophies);
    expect(me.starBonus).toMatchObject({ stars: 3, goal: 5, claimed: false });
    const dRow = await api.db.prepare('SELECT trophies FROM players WHERE id = ?').bind(d.id).first<{ trophies: number }>();
    expect(dRow?.trophies).toBe(120 - res.body.report.trophies);
    // Not 5 stars yet.
    expect((await a.client.call<{ error: string }>('POST', '/api/stars/bonus')).body.error).toBe('not_yet');
    await api.db.prepare('UPDATE raids SET stars = 5 WHERE attacker_id = ?').bind(a.id).run();
    const claim = await a.client.call<{ core: number }>('POST', '/api/stars/bonus');
    expect(claim.status).toBe(200);
    expect((await a.client.call<{ error: string }>('POST', '/api/stars/bonus')).body.error).toBe('claimed');
  });

  it('achievements pay each tier once', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET node_core_lvl = 4, vault_lvl = 6 WHERE id = ?').bind(id).run();
    const list = await client.call<{ achievements: { id: string; ready: boolean; tier: number }[] }>('GET', '/api/achievements');
    expect(list.body.achievements.find((x) => x.id === 'nodecore')).toMatchObject({ ready: true, tier: 0 });
    expect(list.body.achievements.find((x) => x.id === 'stars')?.ready).toBe(false);
    const ok = await client.call<{ tier: number; core: number }>('POST', '/api/achievements/nodecore/claim');
    expect(ok.body.tier).toBe(1);
    expect(ok.body.core).toBe(300);
    expect((await client.call<{ error: string }>('POST', '/api/achievements/nodecore/claim')).body.error).toBe('not_yet');
    expect((await client.call('POST', '/api/achievements/stars/claim')).status).toBe(400);
  });
});
