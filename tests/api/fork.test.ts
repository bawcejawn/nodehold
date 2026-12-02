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
  player: { id: string; core: number; revision: number; levels: Record<string, number>; boostBp: { totalBp: number }; shieldEndsAt: number | null };
  power: { attackPct: Record<string, number> };
  fork: { forks: number; badge: string | null; can: boolean };
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return { client, id: me.player.id };
}

describe('POST /api/fork', () => {
  it('is refused below Node Core 8', async () => {
    const { client } = await guest();
    const me = (await client.call<Me>('GET', '/api/me')).body;
    expect(me.fork.can).toBe(false);
    const res = await client.call<{ error: { code: string } }>('POST', '/api/fork', { revision: me.player.revision });
    expect(res.status).toBe(400);
  });

  it('resets buildings, keeps units, adds a lasting bonus, and milestones do not pay twice', async () => {
    const { client, id } = await guest();
    await api.db
      .prepare(
        'UPDATE players SET node_core_lvl = 8, generator_lvl = 8, vault_lvl = 8, walls_lvl = 6, turrets_lvl = 6, raid_camp_lvl = 7, pulse_beacon_lvl = 5, core = 90000 WHERE id = ?',
      )
      .bind(id)
      .run();
    await api.db.prepare("INSERT OR IGNORE INTO milestones (player_id, key, at) VALUES (?, 'bm:generator:4', 1)").bind(id).run();
    const unitsBefore = await api.db.prepare('SELECT COUNT(*) AS n FROM units WHERE player_id = ?').bind(id).first<{ n: number }>();
    const before = (await client.call<Me>('GET', '/api/me')).body;
    expect(before.fork.can).toBe(true);
    const res = await client.call<{ ok: boolean; forks: number; badge: string }>('POST', '/api/fork', { revision: before.player.revision });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, forks: 1, badge: 'Fork I' });
    const after = (await client.call<Me>('GET', '/api/me')).body;
    expect(Object.values(after.player.levels).every((l) => l === 1)).toBe(true);
    expect(after.player.core).toBeLessThan(600);
    expect(after.player.shieldEndsAt).not.toBeNull();
    expect(after.fork).toMatchObject({ forks: 1, badge: 'Fork I', can: false });
    for (const k of Object.keys(before.power.attackPct)) expect(after.power.attackPct[k]).toBe(before.power.attackPct[k]! + 2);
    expect(after.player.boostBp.totalBp).toBeGreaterThanOrEqual(500);
    const unitsAfter = await api.db.prepare('SELECT COUNT(*) AS n FROM units WHERE player_id = ?').bind(id).first<{ n: number }>();
    expect(unitsAfter?.n).toBe(unitsBefore?.n);

    // Climb the Generator back to 4: the milestone was already paid, so no bonus this time.
    await api.db.prepare('UPDATE players SET node_core_lvl = 5, generator_lvl = 3, core = 5000, last_upgrade_at = 0 WHERE id = ?').bind(id).run();
    const me = (await client.call<Me>('GET', '/api/me')).body;
    const up = await client.call<{ milestone: unknown }>('POST', '/api/buildings/generator/upgrade', { revision: me.player.revision });
    expect(up.status).toBe(200);
    expect(up.body.milestone).toBeNull();
  });

  it('shows the Fork badge on Rivals', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET forks = 2 WHERE id = ?').bind(id).run();
    const res = await client.call<{ byStrength: { isYou: boolean; forkBadge: string | null }[] }>(
      'GET',
      '/api/rivals',
    );
    expect(res.status).toBe(200);
    const list = res.body.byStrength;
    expect(list.find((x) => x.isYou)?.forkBadge).toBe('Fork II');
  });
});
