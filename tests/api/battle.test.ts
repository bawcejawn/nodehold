import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BattleSetup, type Drop, simulate } from '../../src/game';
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
  const s = 900000 + Math.floor(Math.random() * 90000);
  const lv = (L: number) =>
    `node_core_lvl = ${L}, generator_lvl = ${L}, vault_lvl = ${L}, walls_lvl = ${L}, turrets_lvl = ${L}, raid_camp_lvl = ${L}, pulse_beacon_lvl = ${L}`;
  await api.db.batch([
    api.db.prepare(`UPDATE players SET sector_id = ?, x = 10, y = 10, newbie_shield_ends_at = 0, ${lv(attLevel)} WHERE id = ?`).bind(s, a.id),
    api.db.prepare(`UPDATE players SET sector_id = ?, x = 11, y = 10, newbie_shield_ends_at = 0, core = 5000, ${lv(defLevel)} WHERE id = ?`).bind(s, d.id),
  ]);
  return { a, d };
}

let k = 0;
const key = () => `battle-${Date.now()}-${k++}`;

interface Plan {
  name: string;
  setup: BattleSetup;
}
interface RaidRes {
  report: { winner: string; stars: number; destruction: number; lootCore: number; raidId: string; stance: string };
  battle: { setup: BattleSetup; drops: Drop[] };
}

describe('planned attacks', () => {
  it('shows their base and your army, then the battle decides stars and loot', async () => {
    const { a, d } = await pair(2, 3);
    const plan = await a.client.call<Plan>('GET', `/api/raids/plan/${d.id}`);
    expect(plan.status).toBe(200);
    const setup = plan.body.setup;
    expect(setup.structures[0]!.kind).toBe('core');
    expect(setup.army.strike.count).toBe(7);
    const drops: Drop[] = [
      { kind: 'siege', x: -1, y: 3, n: setup.army.siege.count },
      { kind: 'strike', x: -1, y: 2, n: setup.army.strike.count },
      { kind: 'swarm', x: 3, y: 7, n: setup.army.swarm.count },
    ];
    const expected = simulate(setup, drops);
    const res = await a.client.call<RaidRes>('POST', '/api/raids', { defenderId: d.id, drops, idempotencyKey: key() });
    expect(res.status).toBe(200);
    expect(res.body.report.stars).toBe(expected.stars);
    expect(res.body.report.destruction).toBe(expected.destruction);
    expect(res.body.report.winner).toBe(expected.stars > 0 ? 'attacker' : 'defender');
    expect(res.body.report.stance).toBe('swarm');
    if (expected.stars > 0) expect(res.body.report.lootCore).toBeGreaterThan(0);
    // Both sides can watch it again.
    const again = await d.client.call<{ battle: { drops: Drop[] } }>('GET', `/api/raids/${res.body.report.raidId}/battle`);
    expect(again.body.battle.drops).toEqual(drops);
    const row = await api.db.prepare('SELECT stars, destruction FROM raids WHERE id = ?').bind(res.body.report.raidId).first<{ stars: number }>();
    expect(row?.stars).toBe(expected.stars);
  });

  it('a weak attack on a strong base gets no stars and pays the defender', async () => {
    const { a, d } = await pair(6, 1);
    const drops: Drop[] = [{ kind: 'strike', x: -1, y: 3, n: 1 }];
    const res = await a.client.call<RaidRes>('POST', '/api/raids', { defenderId: d.id, drops, idempotencyKey: key() });
    expect(res.status).toBe(200);
    expect(res.body.report.stars).toBe(0);
    expect(res.body.report.winner).toBe('defender');
    expect(res.body.report.lootCore).toBe(0);
  });

  it('rejects drops inside the base or more troops than you have', async () => {
    const { a, d } = await pair(1, 1);
    const inside = await a.client.call<{ error: string }>('POST', '/api/raids', { defenderId: d.id, drops: [{ kind: 'strike', x: 3, y: 3, n: 1 }], idempotencyKey: key() });
    expect(inside.body.error).toBe('bad_drops');
    const many = await a.client.call<{ error: string }>('POST', '/api/raids', { defenderId: d.id, drops: [{ kind: 'siege', x: -1, y: 0, n: 99 }], idempotencyKey: key() });
    expect(many.body.error).toBe('bad_drops');
    const stranger = await guest();
    expect((await stranger.client.call('GET', `/api/raids/plan/${d.id}`)).status).toBe(404);
  });
});
