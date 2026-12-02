import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LocalApi, startLocalApi } from '../support/local-api';

let api: LocalApi;
beforeAll(async () => {
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.dispose();
});

type Cell = { x: number; y: number };
interface Me {
  player: { id: string };
  layout: { walls: Cell[]; turrets: Cell[]; max: { walls: number; turrets: number }; bonus: { strike: number; siege: number; swarm: number } };
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return { client, id: me.player.id, me };
}

let k = 0;
const key = () => `layout-${Date.now()}-${k++}`;

async function pair(defender: Record<string, number>) {
  const a = await guest();
  const d = await guest();
  const sector = 800000 + Math.floor(Math.random() * 100000);
  const sets = Object.keys(defender).map((c) => `, ${c} = ?`).join('');
  await api.db.batch([
    api.db.prepare('UPDATE players SET sector_id = ?, x = 10, y = 10, newbie_shield_ends_at = 0 WHERE id = ?').bind(sector, a.id),
    api.db
      .prepare('INSERT INTO scouts (player_id, sector_id, x, y, moves_used, period_id) SELECT id, ?, 10, 10, 0, period_id FROM players WHERE id = ? ON CONFLICT(player_id) DO UPDATE SET sector_id = excluded.sector_id, x = 10, y = 10')
      .bind(sector, a.id),
    api.db.prepare(`UPDATE players SET sector_id = ?, x = 10, y = 11, newbie_shield_ends_at = 0${sets} WHERE id = ?`).bind(sector, ...Object.values(defender), d.id),
  ]);
  return { a, d };
}

const WEST = {
  walls: [
    { x: 0, y: 2 },
    { x: 1, y: 2 },
    { x: 2, y: 2 },
    { x: 0, y: 3 },
  ],
  turrets: [{ x: 1, y: 1 }],
};

describe('base layout', () => {
  it('a new base starts with the balanced layout', async () => {
    const { me } = await guest();
    expect(me.layout.max).toEqual({ walls: 2, turrets: 1 });
    expect(me.layout.walls).toHaveLength(2);
    expect(me.layout.turrets).toHaveLength(1);
    expect(me.layout.bonus).toEqual({ strike: 4, siege: 2, swarm: 2 });
  });

  it('saves a layout within the limits and refuses one that breaks them', async () => {
    const { client, id } = await guest();
    expect((await client.call('POST', '/api/layout', WEST)).status).toBe(400);
    await api.db.prepare('UPDATE players SET walls_lvl = 2 WHERE id = ?').bind(id).run();
    const ok = await client.call<{ bonus: { strike: number } }>('POST', '/api/layout', WEST);
    expect(ok.status).toBe(200);
    expect(ok.body.bonus.strike).toBe(10);
    const me = (await client.call<Me>('GET', '/api/me')).body;
    expect(me.layout.walls).toEqual(WEST.walls);
    expect(me.layout.bonus.siege).toBe(0);
    const core = await client.call<{ error: string }>('POST', '/api/layout', { walls: [{ x: 3, y: 3 }], turrets: [] });
    expect(core.status).toBe(400);
    expect(core.body.error).toBe('bad_layout');
    expect((await client.call('POST', '/api/layout', { walls: 'x', turrets: [] })).status).toBe(400);
  });

  it('raids face the defender layout for that stance, but computer outposts get none', async () => {
    const { a, d } = await pair({ walls_lvl: 2, turrets_lvl: 1 });
    await d.client.call('POST', '/api/layout', WEST);
    const strike = await a.client.call<{ report: { defense: number } }>('POST', '/api/raids', { defenderId: d.id, stance: 'strike', idempotencyKey: key() });
    expect(strike.status).toBe(200);
    const bot = await pair({ is_bot: 1, walls_lvl: 2, turrets_lvl: 1 });
    const vsBot = await bot.a.client.call<{ report: { defense: number } }>('POST', '/api/raids', { defenderId: bot.d.id, stance: 'strike', idempotencyKey: key() });
    expect(vsBot.status).toBe(200);
    // Same buildings; the player's west wall adds 10% against Strike.
    expect(strike.body.report.defense).toBeGreaterThan(vsBot.body.report.defense);
    expect(Math.round(strike.body.report.defense / 1.1)).toBe(vsBot.body.report.defense);
  });
});
