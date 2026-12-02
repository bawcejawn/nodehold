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
}
interface Index {
  pages: { id: string; found: number; total: number; full: boolean; claimed: boolean }[];
  found: number;
  total: number;
  titles: string[];
  nextPrime: { inDays: number; zone: number } | null;
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return { client, id: me.player.id };
}

describe('node index', () => {
  it('lists every page, empty for a new node', async () => {
    const { client } = await guest();
    const r = await client.call<Index>('GET', '/api/index');
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(16);
    expect(r.body.found).toBe(0);
    expect(r.body.pages.map((p) => [p.id, p.found])).toEqual([
      ['raiders', 0],
      ['defenders', 0],
      ['prime', 0],
    ]);
    expect(r.body.nextPrime).not.toBeNull();
  });

  it('a page pays only when full, and only once', async () => {
    const { client, id } = await guest();
    let me = (await client.call<Me>('GET', '/api/me')).body;
    const early = await client.call<{ error: string }>('POST', '/api/index/raiders/claim', { revision: me.player.revision });
    expect(early.body.error).toBe('not_full');
    for (const kind of ['dart', 'ram', 'mite', 'relay']) {
      await api.db.prepare('INSERT INTO units (player_id, kind, level, copies, equipped) VALUES (?, ?, 1, 0, 0)').bind(id, kind).run();
    }
    const before = me.player.core;
    const ok = await client.call<{ core: number; title: string }>('POST', '/api/index/raiders/claim', { revision: me.player.revision });
    expect(ok.status).toBe(200);
    expect(ok.body.title).toBe('Raid Collector');
    me = (await client.call<Me>('GET', '/api/me')).body;
    expect(me.player.core).toBeGreaterThan(before);
    const twice = await client.call<{ error: string }>('POST', '/api/index/raiders/claim', { revision: me.player.revision });
    expect(twice.body.error).toBe('claimed');
    const r = (await client.call<Index>('GET', '/api/index')).body;
    expect(r.titles).toEqual(['Raid Collector']);
    expect(r.pages[0]!.claimed).toBe(true);
    const rv = (await client.call<{ byStrength: { isYou: boolean; badge: string | null }[] }>('GET', '/api/rivals')).body;
    expect(rv.byStrength.find((x) => x.isYou)!.badge).toBe('Raid Collector');
    expect((await client.call('POST', '/api/index/nope/claim', { revision: me.player.revision })).status).toBe(404);
  });

  it("recruiting today's Prime stray adds its Prime form", async () => {
    const { client, id } = await guest();
    for (const stage of [10, 20, 30]) {
      await api.db.prepare('INSERT INTO campaign_progress (player_id, stage, stars, at) VALUES (?, ?, 1, 0)').bind(id, stage).run();
    }
    const camp = (await client.call<{ strays: { index: number; prime: boolean }[] }>('GET', '/api/campaign')).body;
    const prime = camp.strays.find((s) => s.prime);
    const idx = (await client.call<Index>('GET', '/api/index')).body;
    expect(Boolean(prime)).toBe(idx.nextPrime?.inDays === 0);
    if (!prime) return;
    const r = await client.call<{ prime: boolean }>('POST', `/api/world/strays/${prime.index}/recruit`);
    expect(r.body.prime).toBe(true);
    const after = (await client.call<Index>('GET', '/api/index')).body;
    expect(after.pages[2]!.found).toBe(1);
  });
});
