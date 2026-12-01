import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LocalApi, startLocalApi } from '../support/local-api';

let api: LocalApi;
beforeAll(async () => {
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.dispose();
});

interface MapRes {
  scout: { x: number; y: number; movesLeft: number };
  caches: { x: number; y: number }[];
}

describe('signal caches on the map', () => {
  it('walking onto a cache pays once and removes it from the map', async () => {
    const client = api.client();
    await client.call('POST', '/api/auth/guest');
    const me = (await client.call<{ player: { id: string; core: number; pulse: number } }>('GET', '/api/me')).body;
    const id = me.player.id;
    let map = (await client.call<MapRes>('GET', '/api/map')).body;
    expect(map.caches.length).toBe(3);
    const c = map.caches[0]!;
    // Put the scout just west (or east) of the cache, then step onto it.
    const fromX = c.x > 0 ? c.x - 1 : c.x + 1;
    const dir = c.x > 0 ? 'e' : 'w';
    await api.db
      .prepare('INSERT INTO scouts (player_id, sector_id, x, y, moves_used, period_id) SELECT id, sector_id, ?, ?, 0, period_id FROM players WHERE id = ? ON CONFLICT(player_id) DO UPDATE SET x = excluded.x, y = excluded.y')
      .bind(fromX, c.y, id)
      .run();
    const step = await client.call<{ cache: { core: number; pulse: number } | null }>('POST', '/api/scout/move', { dir });
    expect(step.status).toBe(200);
    expect(step.body.cache).toEqual({ core: 30, coreKept: 30, pulse: 1 });
    map = (await client.call<MapRes>('GET', '/api/map')).body;
    expect(map.caches.length).toBe(2);
    const row = await api.db.prepare('SELECT core, pulse FROM players WHERE id = ?').bind(id).first<{ core: number; pulse: number }>();
    expect(row!.core).toBeGreaterThanOrEqual(me.player.core + 30);
    expect(row!.pulse).toBeGreaterThanOrEqual(me.player.pulse + 1);

    // Step off and back on: no second payment.
    const back = dir === 'e' ? 'w' : 'e';
    await client.call('POST', '/api/scout/move', { dir: back });
    const again = await client.call<{ cache: unknown }>('POST', '/api/scout/move', { dir });
    expect(again.body.cache).toBeNull();
  });
});
