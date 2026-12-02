import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
});
