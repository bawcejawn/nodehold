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
    expect(setup.army.strike.count).toBe(5); // the starter army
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
    // Every dropped troop is spent.
    const army = await a.client.call<{ troops: Record<string, number> }>('GET', '/api/army');
    expect(army.body.troops).toEqual({ strike: 0, siege: 0, swarm: 0, arcer: 0, mender: 0 });
    const empty = await a.client.call<Plan>('GET', `/api/raids/plan/${d.id}`);
    expect(empty.body.setup.army.siege.count).toBe(0);
  });

  it('trains troops with Core, one after another, up to the camp space', async () => {
    const { a } = await pair(1, 1);
    await api.db.prepare('UPDATE players SET core = 2000 WHERE id = ?').bind(a.id).run();
    const before = await a.client.call<{ used: number; capacity: number; kinds: Record<string, { core: number }> }>('GET', '/api/army');
    expect(before.body.capacity).toBe(30);
    expect(before.body.used).toBe(24);
    const ok = await a.client.call<{ queue: { kind: string; at: number }[]; cost: number }>('POST', '/api/army/train', { kind: 'strike', n: 3 });
    expect(ok.status).toBe(200);
    expect(ok.body.cost).toBe(3 * before.body.kinds.strike!.core);
    expect(ok.body.queue).toHaveLength(3);
    expect(ok.body.queue[1]!.at - ok.body.queue[0]!.at).toBe(15000);
    const full = await a.client.call<{ error: string }>('POST', '/api/army/train', { kind: 'siege', n: 1 });
    expect(full.body.error).toBe('camp_full');
    // Finished troops join the army.
    await api.db.prepare("UPDATE army SET queue = '[{\"kind\":\"strike\",\"at\":1}]' WHERE player_id = ?").bind(a.id).run();
    const after = await a.client.call<{ troops: Record<string, number>; queue: unknown[] }>('GET', '/api/army');
    expect(after.body.troops.strike).toBe(6);
    expect(after.body.queue).toHaveLength(0);
  });

  it('a live battle: timed drops, boosts and an end time give the same result on the server', async () => {
    const { a, d } = await pair(2, 3);
    const setup = (await a.client.call<Plan>('GET', `/api/raids/plan/${d.id}`)).body.setup;
    const drops: Drop[] = [
      { kind: 'siege', x: -1, y: 3, n: 1, at: 0 },
      { kind: 'strike', x: -1, y: 2, n: 5, at: 2.5 },
      { kind: 'swarm', x: 3, y: 7, n: 8, at: 6 },
    ];
    const boosts = [{ kind: 'surge' as const, x: 1, y: 3, at: 4 }];
    const expected = simulate(setup, drops, undefined, { boosts, endAt: 30 });
    const res = await a.client.call<RaidRes>('POST', '/api/raids', { defenderId: d.id, drops, boosts, endAt: 30, idempotencyKey: key() });
    expect(res.status).toBe(200);
    expect(res.body.report.destruction).toBe(expected.destruction);
    expect(res.body.report.stars).toBe(expected.stars);
    const fresh = await pair(2, 3);
    const bad = await fresh.a.client.call<{ error: string }>('POST', '/api/raids', {
      defenderId: fresh.d.id,
      drops: [{ kind: 'strike', x: -1, y: 2, n: 1, at: 0.3 }],
      idempotencyKey: key(),
    });
    expect(bad.body.error).toBe('bad_drops');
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
    const many = await a.client.call<{ error: string }>('POST', '/api/raids', { defenderId: d.id, drops: [{ kind: 'siege', x: -1, y: 0, n: 2 }], idempotencyKey: key() });
    expect(many.body.error).toBe('bad_drops');
    const stranger = await guest();
    expect((await stranger.client.call('GET', `/api/raids/plan/${d.id}`)).status).toBe(404);
  });
});
