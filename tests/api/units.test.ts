import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LocalApi, startLocalApi } from '../support/local-api';
import { bestDrops } from '../support/battles';
import type { BattleSetup } from '../../src/game';

let api: LocalApi;
beforeAll(async () => {
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.dispose();
});

interface Me {
  player: { id: string; core: number };
  power: { attackPct: { strike: number }; defensePct: number };
  units: { kind: string; level: number; copies: number; equipped: boolean }[];
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return { client, id: me.player.id };
}
const me = async (c: Awaited<ReturnType<typeof guest>>['client']) => (await c.call<Me>('GET', '/api/me')).body;

describe('units', () => {
  it('a new node gets a Spark Dart and a Bulwark Bot with the opening reward', async () => {
    const { client } = await guest();
    expect((await me(client)).units).toEqual([]);
    await client.call('POST', '/api/intro/claim');
    const m = await me(client);
    expect(m.units.map((u) => u.kind).sort()).toEqual(['bulwark', 'dart']);
    expect(m.power.attackPct.strike).toBe(3);
    expect(m.power.defensePct).toBe(2);
  });

  it('a stray joins once a day; a second of the same kind is a copy', async () => {
    const { client, id } = await guest();
    const camp = (await client.call<{ strays: { index: number; kind: string }[] }>('GET', '/api/campaign')).body;
    const s = camp.strays[0]!;
    const r = await client.call<{ kind: string; isNew: boolean }>('POST', `/api/world/strays/${s.index}/recruit`);
    expect(r.status).toBe(200);
    expect(r.body.isNew).toBe(true);
    expect((await client.call('POST', `/api/world/strays/${s.index}/recruit`)).status).toBe(400);
    // Stray 1 is behind the first gate.
    expect((await client.call('POST', '/api/world/strays/1/recruit')).status).toBe(400);
    await api.db.prepare('INSERT INTO campaign_progress (player_id, stage, stars, at) VALUES (?, 10, 1, 0)').bind(id).run();
    // Stray 1 is a long walk away: an instant pickup is refused, one after the walk time is fine.
    expect((await client.call<{ error: string }>('POST', '/api/world/strays/1/recruit')).status).toBe(400);
    await api.db.prepare('UPDATE world_pos SET at = at - 600000 WHERE player_id = ?').bind(id).run();
    const again = await client.call<{ kind: string }>('POST', '/api/world/strays/1/recruit');
    expect(again.status).toBe(200);
    const u = (await me(client)).units;
    expect(u.find((x) => x.kind === s.kind)).toBeTruthy();
  });

  it('levels up with copies and Core, and keeps the squad to 3 of each role', async () => {
    const { client, id } = await guest();
    await client.call('POST', '/api/intro/claim');
    expect((await client.call('POST', '/api/units/dart/level')).status).toBe(400);
    await api.db.prepare("UPDATE units SET copies = 1 WHERE player_id = ? AND kind = 'dart'").bind(id).run();
    const before = (await me(client)).player.core;
    const r = await client.call<{ level: number }>('POST', '/api/units/dart/level');
    expect(r.status).toBe(200);
    expect(r.body.level).toBe(2);
    expect((r.body as { evolved?: string | null }).evolved).toBeNull();
    const m = await me(client);
    expect(m.player.core).toBe(before - 150);
    expect(m.power.attackPct.strike).toBe(6);
    for (const k of ['ram', 'mite', 'relay']) {
      await api.db.prepare('INSERT INTO units (player_id, kind, level, copies, equipped) VALUES (?, ?, 1, 0, 0)').bind(id, k).run();
    }
    expect((await client.call('POST', '/api/units/ram/equip', { equipped: true })).status).toBe(200);
    expect((await client.call('POST', '/api/units/mite/equip', { equipped: true })).status).toBe(200);
    expect((await client.call('POST', '/api/units/relay/equip', { equipped: true })).status).toBe(400);
    expect((await client.call('POST', '/api/units/dart/equip', { equipped: false })).status).toBe(200);
    expect((await client.call('POST', '/api/units/relay/equip', { equipped: true })).status).toBe(200);
    expect((await me(client)).power.attackPct.strike).toBe(1);
  });

  it('a zone warden drops a unit on its first fall', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET raid_camp_lvl = 8 WHERE id = ?').bind(id).run();
    for (let s = 1; s <= 9; s++) {
      await api.db.prepare('INSERT INTO campaign_progress (player_id, stage, stars, at) VALUES (?, ?, 1, 0)').bind(id, s).run();
    }
    const plan = (await client.call<{ setup: BattleSetup }>('GET', '/api/campaign/10/plan')).body;
    const r = await client.call<{ unit: { kind: string } | null }>('POST', '/api/campaign/10/attack', { drops: bestDrops(plan.setup) });
    expect(r.status).toBe(200);
    expect(r.body.unit?.kind).toBe('bulwark');
    expect((await me(client)).units.some((u) => u.kind === 'bulwark')).toBe(true);
  });

  it('a unit evolves into a new form at level 3', async () => {
    const { client, id } = await guest();
    await client.call('POST', '/api/intro/claim');
    await api.db.prepare("UPDATE units SET level = 2, copies = 2 WHERE player_id = ? AND kind = 'dart'").bind(id).run();
    await api.db.prepare('UPDATE players SET core = 2000 WHERE id = ?').bind(id).run();
    const r = await client.call<{ level: number; evolved: string | null }>('POST', '/api/units/dart/level');
    expect(r.body).toMatchObject({ level: 3, evolved: 'Arc Lance' });
    const dart = (await client.call<{ units: { kind: string; form: number; formName: string }[] }>('GET', '/api/me')).body.units.find((u) => u.kind === 'dart')!;
    expect(dart).toMatchObject({ form: 1, formName: 'Arc Lance' });
  });
});
