import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMP_GRACE_MS, EMP_MS, GOLD_SHARD_MULT, hunterBounty } from '../../src/game';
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
    expect(r.body).toMatchObject({ lost: 30, cooldown: false });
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
    // Pretend the walk between the two shards took a while (the reach check is not under test here).
    await api.db.prepare('UPDATE world_pos SET at = at - 600000').run();
    const b = await client.call<{ coreKept: number }>('POST', `/api/world/shards/${gold.index}/collect`);
    expect(a.body.coreKept).toBe(camp.shardCore);
    expect(b.body.coreKept).toBe(camp.shardCore * GOLD_SHARD_MULT);
  });

  it('an EMP lets you zap a hunter once for a bounty, and it counts on the weekly board', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET core = 0, node_core_lvl = 2, vault_lvl = 5 WHERE id = ?').bind(id).run();
    const camp = (await client.call<{ emps: { zone: number }[]; zapped: string[] }>('GET', '/api/campaign')).body;
    expect(camp.emps.map((e) => e.zone)).toContain(0);
    expect(camp.zapped).toEqual([]);
    // No EMP yet: no zap.
    expect((await client.call('POST', '/api/world/zap', { hunterId: '0-0' })).status).toBe(400);
    const e = await client.call<{ until: number }>('POST', '/api/world/emp', { zone: 0 });
    expect(e.status).toBe(200);
    expect((await client.call('POST', '/api/world/emp', { zone: 0 })).status).toBe(400);
    expect((await client.call('POST', '/api/world/emp', { zone: 3 })).status).toBe(400);
    const z = await client.call<{ coreKept: number }>('POST', '/api/world/zap', { hunterId: '0-0' });
    expect(z.status).toBe(200);
    expect(z.body.coreKept).toBe(hunterBounty(0, 2));
    expect((await client.call('POST', '/api/world/zap', { hunterId: '0-0' })).status).toBe(400);
    expect((await client.call('POST', '/api/world/zap', { hunterId: 'nope' })).status).toBe(404);
    const after = (await client.call<{ emps: { zone: number }[]; zapped: string[] }>('GET', '/api/campaign')).body;
    expect(after.emps.map((x) => x.zone)).not.toContain(0);
    expect(after.zapped).toEqual(['0-0']);
    const rivals = (await client.call<{ you: { rating: number } }>('GET', '/api/rivals')).body;
    expect(rivals.you.rating).toBe(6);
  });

  it('a zap after the EMP wore off is refused', async () => {
    const { client, id } = await guest();
    await client.call('POST', '/api/world/emp', { zone: 0 });
    await api.db
      .prepare("UPDATE world_claims SET at = at - ? WHERE player_id = ? AND kind = 'emp'")
      .bind(EMP_MS + EMP_GRACE_MS + 1000, id)
      .run();
    const z = await client.call<{ error: string }>('POST', '/api/world/zap', { hunterId: '0-0' });
    expect(z.status).toBe(400);
  });
});
