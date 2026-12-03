import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WORLD_EVENTS, withEventBonus } from '../../src/game';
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
  const me = (await client.call<{ player: { id: string; revision: number; core: number } }>('GET', '/api/me')).body;
  return { client, id: me.player.id, me };
}

let k = 0;
const key = () => `early-${Date.now()}-${k++}`;

/** Attacker at (10,10) next to a target at (10,11) in a fresh sector. */
async function pair(defender: Record<string, number>, attacker: Record<string, number> = {}) {
  const a = await guest();
  const d = await guest();
  const sector = 900000 + Math.floor(Math.random() * 100000);
  const sets = (o: Record<string, number>) => Object.keys(o).map((c) => `, ${c} = ?`).join('');
  await api.db.batch([
    api.db
      .prepare(`UPDATE players SET sector_id = ?, x = 10, y = 10, newbie_shield_ends_at = 0${sets(attacker)} WHERE id = ?`)
      .bind(sector, ...Object.values(attacker), a.id),
    api.db
      .prepare('INSERT INTO scouts (player_id, sector_id, x, y, moves_used, period_id) SELECT id, ?, 10, 10, 0, period_id FROM players WHERE id = ? ON CONFLICT(player_id) DO UPDATE SET sector_id = excluded.sector_id, x = 10, y = 10')
      .bind(sector, a.id),
    api.db
      .prepare(`UPDATE players SET sector_id = ?, x = 10, y = 11, newbie_shield_ends_at = 0${sets(defender)} WHERE id = ?`)
      .bind(sector, ...Object.values(defender), d.id),
  ]);
  return { a, d };
}

const raidsLeft = async (c: Awaited<ReturnType<typeof guest>>['client']) =>
  (await c.call<{ player: { raidsLeft: number } }>('GET', '/api/me')).body.player.raidsLeft;

describe('early-game safety net', () => {
  it('rookie retry: a new player losing to an outpost keeps the attempt', async () => {
    const { a, d } = await pair({ is_bot: 1, walls_lvl: 3, turrets_lvl: 3, node_core_lvl: 3 });
    const r = await a.client.call<{ report: { winner: string }; refunded: boolean }>('POST', '/api/raids', {
      defenderId: d.id,
      stance: 'strike',
      idempotencyKey: key(),
    });
    expect(r.body.report.winner).toBe('defender');
    expect(r.body.refunded).toBe(true);
    expect(await raidsLeft(a.client)).toBe(3);
  });

  it('no refund against a real player, or after the first 3 days', async () => {
    const vsPlayer = await pair({ walls_lvl: 3, turrets_lvl: 3, node_core_lvl: 3 });
    // The first lost raid of the day is a second chance (attempt kept); the next one uses the attempt.
    const r1 = await vsPlayer.a.client.call<{ refunded: boolean; secondChance: boolean }>('POST', '/api/raids', { defenderId: vsPlayer.d.id, stance: 'strike', idempotencyKey: key() });
    expect(r1.body.refunded).toBe(false);
    expect(r1.body.secondChance).toBe(true);
    expect(await raidsLeft(vsPlayer.a.client)).toBe(3);
    await api.db.prepare("INSERT OR REPLACE INTO army (player_id, strike, siege, swarm, queue) VALUES (?, 2, 0, 2, '[]')").bind(vsPlayer.a.id).run();
    await api.db.prepare('UPDATE players SET last_raid_req_at = 0 WHERE id = ?').bind(vsPlayer.a.id).run();
    const r1b = await vsPlayer.a.client.call<{ refunded: boolean; secondChance: boolean }>('POST', '/api/raids', {
      defenderId: vsPlayer.d.id,
      drops: [{ kind: 'swarm', x: -1, y: 0, n: 1 }],
      idempotencyKey: key(),
    });
    expect(r1b.body.secondChance).toBe(false);
    expect(await raidsLeft(vsPlayer.a.client)).toBe(2);

    const old = await pair({ is_bot: 1, walls_lvl: 3, turrets_lvl: 3, node_core_lvl: 3 }, { created_at: Date.now() - 4 * 86_400_000 });
    const r2 = await old.a.client.call<{ refunded: boolean }>('POST', '/api/raids', { defenderId: old.d.id, stance: 'strike', idempotencyKey: key() });
    expect(r2.body.refunded).toBe(false);
    expect(await raidsLeft(old.a.client)).toBe(3);
  });

  it('a win on an outpost pays up to 250 Core x Raid Camp (what it holds) and shields it for 4 hours', async () => {
    const { a, d } = await pair({ is_bot: 1, walls_lvl: 1, turrets_lvl: 1, node_core_lvl: 1, core: 300 }, { raid_camp_lvl: 2, node_core_lvl: 2 });
    const r = await a.client.call<{ report: { winner: string; lootCore: number; defenderShieldEndsAt: number } }>('POST', '/api/raids', {
      defenderId: d.id,
      stance: 'swarm',
      idempotencyKey: key(),
    });
    expect(r.body.report.winner).toBe('attacker');
    expect(r.body.report.lootCore).toBe(300);
    const hours = (r.body.report.defenderShieldEndsAt - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(3.9);
    expect(hours).toBeLessThanOrEqual(4);
  });

  it('overclock pays one hour of Generator output, then cools down for 3 hours', async () => {
    const { client, me } = await guest();
    const before = (await client.call<{ overclock: { readyAt: number; core: number }; event: { id: string } }>('GET', '/api/me')).body;
    const pct = WORLD_EVENTS.find((e) => e.id === before.event.id)!.overclockPct;
    expect(before.overclock.core).toBe(withEventBonus(60, pct));
    const r = await client.call<{ core: number; coreKept: number }>('POST', '/api/overclock', { revision: me.player.revision });
    expect(r.status).toBe(200);
    expect(r.body.coreKept).toBe(withEventBonus(60, pct));
    const again = await client.call<{ error: string }>('POST', '/api/overclock', {});
    expect(again.status).toBe(400);
    expect(again.body.error).toBe('not_ready');
  });
});
