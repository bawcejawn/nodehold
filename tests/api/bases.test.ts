import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PLOTS_PER_ZONE } from '../../src/game';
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

interface WB {
  id: string;
  plot: number;
  x: number;
  y: number;
  house: boolean;
  locked: boolean;
  visited: boolean;
  revengeRaidId: string | null;
  intel: { walls: number; turrets: number; hint: { stance: string; strength: string }[] };
}

let k = 0;
const key = () => `bases-${Date.now()}-${k++}`;

/** A fresh sector with you at (10,10) and the given neighbours at (10 + dx, 10). */
async function sector(n: number) {
  const me = await guest();
  const s = 700000 + Math.floor(Math.random() * 90000);
  await api.db.prepare('UPDATE players SET sector_id = ?, x = 10, y = 10, newbie_shield_ends_at = 0 WHERE id = ?').bind(s, me.id).run();
  const others: string[] = [];
  for (let i = 1; i <= n; i++) {
    const o = await guest();
    await api.db.prepare('UPDATE players SET sector_id = ?, x = ?, y = 10, newbie_shield_ends_at = 0 WHERE id = ?').bind(s, 10 + i, o.id).run();
    others.push(o.id);
  }
  return { me, others };
}

describe('bases in the Wastes', () => {
  it('lists your closest neighbours on plots, nearest first, with their defense', async () => {
    const { me, others } = await sector(3);
    const r = await me.client.call<{ bases: WB[]; openGates: number }>('GET', '/api/world/bases');
    expect(r.status).toBe(200);
    expect(r.body.bases.map((b) => b.id)).toEqual(others);
    expect(r.body.bases.map((b) => b.plot)).toEqual([0, 1, 2]);
    expect(r.body.bases[0]!.intel.walls).toBe(1);
    expect(r.body.bases[0]!.intel.hint).toHaveLength(3);
    expect(r.body.bases[0]!.locked).toBe(false);
    expect(JSON.stringify(r.body)).not.toMatch(/"core"/);
  });

  it('walking up to a base counts once for the visit mission', async () => {
    const { me, others } = await sector(1);
    const first = await me.client.call<{ first: boolean }>('POST', `/api/world/bases/${others[0]}/visit`);
    expect(first.body.first).toBe(true);
    const again = await me.client.call<{ first: boolean }>('POST', `/api/world/bases/${others[0]}/visit`);
    expect(again.body.first).toBe(false);
    const me2 = (await me.client.call<{ daily: { counters: { scouted: number } } }>('GET', '/api/me')).body;
    expect(me2.daily.counters.scouted).toBe(1);
    const list = (await me.client.call<{ bases: WB[] }>('GET', '/api/world/bases')).body.bases;
    expect(list[0]!.visited).toBe(true);
    expect((await me.client.call('POST', '/api/world/bases/nobody/visit')).status).toBe(404);
  });

  it('a base behind a closed gate cannot be raided until the warden falls', async () => {
    const { me, others } = await sector(PLOTS_PER_ZONE + 1);
    const list = (await me.client.call<{ bases: WB[] }>('GET', '/api/world/bases')).body.bases;
    const far = list.find((b) => b.plot === PLOTS_PER_ZONE)!;
    expect(far.id).toBe(others[PLOTS_PER_ZONE]);
    expect(far.locked).toBe(true);
    const refused = await me.client.call<{ error: string }>('POST', '/api/raids', { defenderId: far.id, stance: 'strike', idempotencyKey: key() });
    expect(refused.body.error).toBe('out_of_range');
    await api.db.prepare('INSERT INTO campaign_progress (player_id, stage, stars, at) VALUES (?, 10, 1, 0)').bind(me.id).run();
    const ok = await me.client.call('POST', '/api/raids', { defenderId: far.id, stance: 'strike', idempotencyKey: key() });
    expect(ok.status).toBe(200);
  });
});
