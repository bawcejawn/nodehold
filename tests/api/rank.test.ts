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
  player: { id: string; core: number; revision: number };
  introDone: boolean;
  rank: { rank: number; pending: number[]; pendingCore: number; pendingPulse: number; nextReward: number };
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return { client, id: me.player.id, me };
}

describe('opening reward and Node Rank', () => {
  it('a new player has not done the opening and starts at rank 1 with nothing waiting', async () => {
    const { me } = await guest();
    expect(me.introDone).toBe(false);
    expect(me.rank.rank).toBe(1);
    expect(me.rank.pending).toEqual([]);
  });

  it('pays the opening reward once', async () => {
    const { client, me } = await guest();
    const r = await client.call<{ coreKept: number }>('POST', '/api/intro/claim');
    expect(r.status).toBe(200);
    expect(r.body.coreKept).toBeGreaterThan(0);
    const after = (await client.call<Me>('GET', '/api/me')).body;
    expect(after.introDone).toBe(true);
    expect(after.player.core).toBe(me.player.core + r.body.coreKept);
    const again = await client.call('POST', '/api/intro/claim');
    expect(again.status).toBe(400);
  });

  it('pays every rank reached and refuses a second claim', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET generator_lvl = 2, vault_lvl = 3 WHERE id = ?').bind(id).run();
    const me = (await client.call<Me>('GET', '/api/me')).body;
    expect(me.rank.rank).toBe(4);
    expect(me.rank.pending).toEqual([2, 3, 4]);
    expect(me.rank.pendingCore).toBe(200 + 250 + 300);
    const r = await client.call<{ ranks: number[]; pulse: number }>('POST', '/api/rank/claim');
    expect(r.status).toBe(200);
    expect(r.body.ranks).toEqual([2, 3, 4]);
    expect(r.body.pulse).toBe(6);
    const after = (await client.call<Me>('GET', '/api/me')).body;
    expect(after.rank.pending).toEqual([]);
    const again = await client.call('POST', '/api/rank/claim');
    expect(again.status).toBe(400);
  });
});
