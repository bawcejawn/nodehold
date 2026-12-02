import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { upgradeCost } from '../../src/game';
import { type LocalApi, startLocalApi } from '../support/local-api';

let api: LocalApi;
beforeAll(async () => {
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.dispose();
});

interface Me {
  player: { id: string; core: number; pulse: number; revision: number };
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return { client, id: me.player.id };
}

describe('building milestones', () => {
  it('reaching level 4 pays a one-time bonus; level 3 pays none', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET node_core_lvl = 5, generator_lvl = 2, vault_lvl = 5, core = 5000 WHERE id = ?').bind(id).run();
    let me = (await client.call<Me>('GET', '/api/me')).body;
    const to3 = await client.call<{ milestone: unknown; core: number }>('POST', '/api/buildings/generator/upgrade', { revision: me.player.revision });
    expect(to3.status).toBe(200);
    expect(to3.body.milestone).toBeNull();
    await api.db.prepare('UPDATE players SET last_upgrade_at = 0 WHERE id = ?').bind(id).run();
    await api.db.prepare('UPDATE builds SET done_at = 0 WHERE player_id = ?').bind(id).run(); // the builder finishes
    me = (await client.call<Me>('GET', '/api/me')).body;
    const to4 = await client.call<{ milestone: { core: number; coreKept: number; pulse: number }; core: number }>('POST', '/api/buildings/generator/upgrade', {
      revision: me.player.revision,
    });
    expect(to4.status).toBe(200);
    expect(to4.body.milestone).toEqual({ core: 400, coreKept: 400, pulse: 3 });
    const after = (await client.call<Me>('GET', '/api/me')).body;
    expect(after.player.core).toBeGreaterThanOrEqual(me.player.core - upgradeCost(4) + 400);
    expect(after.player.core).toBeLessThan(me.player.core - upgradeCost(4) + 405);
    expect(after.player.pulse).toBeGreaterThanOrEqual(me.player.pulse + 3);
    const row = await api.db.prepare('SELECT key FROM milestones WHERE player_id = ? AND key = ?').bind(id, 'bm:generator:4').first();
    expect(row).not.toBeNull();
  });
});
