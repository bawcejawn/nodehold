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
  player: { id: string; core: number; revision: number; levels: Record<string, number> };
  builders: { total: number; busy: number; builds: { type: string; level: number; doneAt: number }[] };
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return { client, id: me.player.id };
}

async function upgrade(client: ReturnType<LocalApi['client']>, id: string, type: string) {
  await api.db.prepare('UPDATE players SET last_upgrade_at = 0 WHERE id = ?').bind(id).run();
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return client.call<{ level: number; to: number; doneAt: number | null; error?: string }>('POST', `/api/buildings/${type}/upgrade`, {
    revision: me.player.revision,
  });
}

describe('builders and upgrade timers', () => {
  it('level 2 is instant; later levels take a builder until the timer ends', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET node_core_lvl = 3, core = 20000, vault_lvl = 5 WHERE id = ?').bind(id).run();
    const first = await upgrade(client, id, 'generator');
    expect(first.body).toMatchObject({ level: 2, doneAt: null });
    const timed = await upgrade(client, id, 'generator');
    expect(timed.status).toBe(200);
    expect(timed.body.level).toBe(2);
    expect(timed.body.to).toBe(3);
    expect(timed.body.doneAt! - Date.now()).toBeGreaterThan(25_000);
    let me = (await client.call<Me>('GET', '/api/me')).body;
    expect(me.player.levels.generator).toBe(2);
    expect(me.builders).toMatchObject({ total: 2, busy: 1 });
    expect((await upgrade(client, id, 'generator')).body.error).toBe('building');
    // A second builder takes another job; a third job has to wait.
    await api.db.prepare('UPDATE players SET walls_lvl = 2, turrets_lvl = 2 WHERE id = ?').bind(id).run();
    expect((await upgrade(client, id, 'walls')).status).toBe(200);
    expect((await upgrade(client, id, 'turrets')).body.error).toBe('no_builder');
    // Time passes: the upgrades finish on the next visit and the builders are free.
    await api.db.prepare('UPDATE builds SET done_at = ? WHERE player_id = ?').bind(Date.now() - 1000, id).run();
    me = (await client.call<Me>('GET', '/api/me')).body;
    expect(me.player.levels.generator).toBe(3);
    expect(me.player.levels.walls).toBe(3);
    expect(me.builders.busy).toBe(0);
    expect((await upgrade(client, id, 'turrets')).status).toBe(200);
  });

  it('a Hard Fork clears upgrades in progress', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET node_core_lvl = 8, generator_lvl = 3, core = 90000, vault_lvl = 8 WHERE id = ?').bind(id).run();
    expect((await upgrade(client, id, 'generator')).body.doneAt).not.toBeNull();
    const me = (await client.call<Me>('GET', '/api/me')).body;
    expect((await client.call('POST', '/api/fork', { revision: me.player.revision })).status).toBe(200);
    const after = (await client.call<Me>('GET', '/api/me')).body;
    expect(after.builders.busy).toBe(0);
  });
});
