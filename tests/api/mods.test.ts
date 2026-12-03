import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LocalApi, startLocalApi } from '../support/local-api';

let api: LocalApi;
beforeAll(async () => {
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.dispose();
});

interface Me {
  player: { id: string; vault: { protectPct: number } };
  mods: { pending: { building: string; level: number }[]; bonuses: { attackPct: number; protectPct: number } };
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return { client, id: me.player.id, me };
}

describe('node mods', () => {
  it('opens a pick for each new level and keeps the pick', async () => {
    const { client, id, me } = await guest();
    expect(me.mods.pending).toEqual([]);
    await api.db.prepare('UPDATE players SET raid_camp_lvl = 2, walls_lvl = 2 WHERE id = ?').bind(id).run();
    const before = (await client.call<Me>('GET', '/api/me')).body;
    expect(before.mods.pending).toHaveLength(2);
    const r = await client.call<{ mod: { name: string } }>('POST', '/api/mods', { building: 'raid_camp', level: 2, choice: 0 });
    expect(r.status).toBe(200);
    expect(r.body.mod.name).toBe('Overdrive');
    expect((await client.call('POST', '/api/mods', { building: 'walls', level: 2, choice: 1 })).status).toBe(200);
    const after = (await client.call<Me>('GET', '/api/me')).body;
    expect(after.mods.pending).toEqual([]);
    expect(after.mods.bonuses.attackPct).toBe(3);
    expect(after.player.vault.protectPct).toBe(before.player.vault.protectPct + 2);
  });

  it('refuses a level not reached, a second pick and a building without mods', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET walls_lvl = 2 WHERE id = ?').bind(id).run();
    expect((await client.call('POST', '/api/mods', { building: 'walls', level: 3, choice: 0 })).status).toBe(400);
    expect((await client.call('POST', '/api/mods', { building: 'walls', level: 2, choice: 0 })).status).toBe(200);
    expect((await client.call('POST', '/api/mods', { building: 'walls', level: 2, choice: 1 })).status).toBe(400);
    expect((await client.call('POST', '/api/mods', { building: 'generator', level: 2, choice: 0 })).status).toBe(400);
    expect((await client.call('POST', '/api/mods', { building: 'walls', level: 2, choice: 2 })).status).toBe(400);
  });

  it('Overdrive makes your troops hit harder', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET raid_camp_lvl = 2 WHERE id = ?').bind(id).run();
    type Plan = { setup: { army: Record<string, { hp: number }> } };
    const plain = (await client.call<Plan>('GET', '/api/campaign/1/plan')).body;
    await client.call('POST', '/api/mods', { building: 'raid_camp', level: 2, choice: 0 });
    const modded = (await client.call<Plan>('GET', '/api/campaign/1/plan')).body;
    expect(modded.setup.army.siege!.hp).toBeGreaterThan(plain.setup.army.siege!.hp);
  });
});
