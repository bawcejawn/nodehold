import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GOLD_SHARD_MULT } from '../../src/game';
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

describe('glitch hunters', () => {
  it('a catch takes Core above the safe share, then cools down', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET core = 1000, node_core_lvl = 2 WHERE id = ?').bind(id).run();
    const r = await client.call<{ lost: number; cooldown: boolean }>('POST', '/api/world/caught', { zone: 0 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ lost: 60, cooldown: false });
    const again = await client.call<{ lost: number; cooldown: boolean }>('POST', '/api/world/caught', { zone: 0 });
    expect(again.body).toMatchObject({ lost: 0, cooldown: true });
    expect((await client.call<{ error: string }>('POST', '/api/world/caught', { zone: 3 })).status).toBe(400);
  });

  it('never takes the safe share', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET core = 10 WHERE id = ?').bind(id).run();
    const r = await client.call<{ lost: number }>('POST', '/api/world/caught', { zone: 0 });
    expect(r.body.lost).toBeLessThanOrEqual(7);
  });

  it(`a gold shard pays ${GOLD_SHARD_MULT}x a normal one`, async () => {
    const { client } = await guest();
    const camp = (await client.call<{ shards: { index: number; gold: boolean }[]; shardCore: number }>('GET', '/api/campaign')).body;
    const gold = camp.shards.find((s) => s.gold && s.index < 3)!;
    const plain = camp.shards.find((s) => !s.gold && s.index < 3)!;
    const a = await client.call<{ coreKept: number }>('POST', `/api/world/shards/${plain.index}/collect`);
    const b = await client.call<{ coreKept: number }>('POST', `/api/world/shards/${gold.index}/collect`);
    expect(a.body.coreKept).toBe(camp.shardCore);
    expect(b.body.coreKept).toBe(camp.shardCore * GOLD_SHARD_MULT);
  });
});
