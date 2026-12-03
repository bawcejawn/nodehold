import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
  const login = await client.call('POST', '/api/auth/guest');
  expect(login.status).toBe(200);
  const me = await client.call<Me>('GET', '/api/me');
  return { client, me: me.body, id: me.body.player.id };
}

interface Me {
  player: {
    id: string;
    core: number;
    pulse: number;
    revision: number;
    raidsLeft: number;
    scoutMovesLeft: number;
    levels: Record<string, number>;
    newbieShieldEndsAt: number | null;
    sectorId: number;
    home: { x: number; y: number };
    boostBp: { producerBp: number; beaconBp: number; totalBp: number };
    streak: number;
  };
  flags: Record<string, boolean>;
  checkedInToday: boolean;
}

async function row(id: string) {
  return (await api.db.prepare('SELECT * FROM players WHERE id = ?').bind(id).first<Record<string, number | string>>())!;
}

describe('health and auth', () => {
  it('GET /api/health works without a session', async () => {
    const res = await api.client().call<{ ok: boolean }>('GET', '/api/health');
    expect(res.body.ok).toBe(true);
  });

  it('protected routes need a session', async () => {
    const res = await api.client().call('GET', '/api/me');
    expect(res.status).toBe(401);
  });

  it('Play free resumes the same base on refresh', async () => {
    const { client, id } = await guest();
    const again = await client.call<{ resumed: boolean }>('POST', '/api/auth/guest');
    expect(again.body.resumed).toBe(true);
    const me = await client.call<Me>('GET', '/api/me');
    expect(me.body.player.id).toBe(id);
  });

  it('logout clears the session', async () => {
    const { client } = await guest();
    await client.call('POST', '/api/auth/logout');
    expect((await client.call('GET', '/api/me')).status).toBe(401);
  });

  it('rejects a bad wallet address and a bad signature', async () => {
    const client = api.client();
    expect((await client.call('POST', '/api/auth/wallet/challenge', { address: 'not-an-address' })).status).toBe(400);
    expect((await client.call('POST', '/api/auth/wallet/verify', { address: 'x', signature: 'y' })).status).toBe(400);
  });
});

describe('new player (section 2.1)', () => {
  it('starts with 200 Core, 100 Pulse, level 1 buildings and a 24-hour newbie shield', async () => {
    const { me } = await guest();
    expect(me.player.core).toBe(200);
    expect(me.player.pulse).toBe(100);
    expect(Object.values(me.player.levels)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(Object.keys(me.player.levels)).toHaveLength(7);
    expect(me.player.raidsLeft).toBe(3);
    expect(me.player.scoutMovesLeft).toBe(8);
    const left = (me.player.newbieShieldEndsAt ?? 0) - Date.now();
    expect(left).toBeGreaterThan(23.9 * 3600_000);
    expect(left).toBeLessThanOrEqual(24 * 3600_000);
    expect(me.player.boostBp.producerBp).toBe(0);
  });

  it('flags are all off', async () => {
    const { me } = await guest();
    expect(Object.values(me.flags).every((f) => f === false)).toBe(true);
  });

  it('is not placed next to a Node Core 4+ base', async () => {
    const big = await guest();
    await api.db.prepare('UPDATE players SET node_core_lvl = 6 WHERE id = ?').bind(big.id).run();
    const b = await row(big.id);
    for (let i = 0; i < 5; i++) {
      const g = await guest();
      const r = await row(g.id);
      if (r.sector_id !== b.sector_id) continue;
      const dist = Math.max(Math.abs(Number(r.x) - Number(b.x)), Math.abs(Number(r.y) - Number(b.y)));
      expect(dist).toBeGreaterThan(1);
    }
  });
});

describe('economy', () => {
  it('Core ticks up on read without writing', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET core_updated_at = core_updated_at - 3600000, pulse_updated_at = pulse_updated_at - 3600000 WHERE id = ?').bind(id).run();
    const before = await row(id);
    const me = await client.call<Me>('GET', '/api/me');
    expect(me.body.player.core).toBe(260);
    expect(me.body.player.pulse).toBe(102);
    await client.call('GET', '/api/base');
    await client.call('GET', '/api/map');
    await client.call('GET', '/api/me/daily-hook');
    await client.call('GET', '/api/reports');
    await client.call('GET', '/api/shop');
    await client.call('GET', '/api/producers');
    await client.call('GET', '/api/leaders?board=pulse');
    expect(await row(id)).toEqual(before);
  });

  it('upgrading Generator to 2 costs 150 Core after Node Core 2, and persists accrued Core', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET core = 1000 WHERE id = ?').bind(id).run();
    let me = (await client.call<Me>('GET', '/api/me')).body;
    const blocked = await client.call<{ error: string }>('POST', '/api/buildings/generator/upgrade', { revision: me.player.revision });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toBe('node_core_gate');

    const nc = await client.call<{ cost: number; revision: number }>('POST', '/api/buildings/node_core/upgrade', { revision: me.player.revision });
    expect(nc.status).toBe(200);
    expect(nc.body.cost).toBe(150);
    await api.db.prepare('UPDATE players SET last_upgrade_at = 0 WHERE id = ?').bind(id).run();
    me = (await client.call<Me>('GET', '/api/me')).body;
    const gen = await client.call<{ cost: number; core: number }>('POST', '/api/buildings/generator/upgrade', { revision: me.player.revision });
    expect(gen.status).toBe(200);
    expect(gen.body.cost).toBe(150);
    const r = await row(id);
    expect(r.generator_lvl).toBe(2);
    expect(Number(r.core)).toBeGreaterThanOrEqual(700);
    expect(Number(r.core)).toBeLessThan(705);
  });

  it('a stale revision gets 409', async () => {
    const { client } = await guest();
    const res = await client.call('POST', '/api/buildings/node_core/upgrade', { revision: 999 });
    expect(res.status).toBe(409);
  });

  it('not enough Core is rejected', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET core = 10 WHERE id = ?').bind(id).run();
    const me = (await client.call<Me>('GET', '/api/me')).body;
    const res = await client.call<{ error: string }>('POST', '/api/buildings/node_core/upgrade', { revision: me.player.revision });
    expect(res.body.error).toBe('not_enough_core');
  });

  it('collect counts the daily streak', async () => {
    const { client } = await guest();
    expect((await client.call<Me>('GET', '/api/me')).body.checkedInToday).toBe(false);
    await client.call('POST', '/api/base/collect');
    const me = (await client.call<Me>('GET', '/api/me')).body;
    expect(me.checkedInToday).toBe(true);
    expect(me.player.streak).toBe(1);
  });

  it('daily hook returns the documented JSON', async () => {
    const { client } = await guest();
    const res = await client.call<Record<string, unknown>>('GET', '/api/me/daily-hook');
    expect(Object.keys(res.body).sort()).toEqual(['coreWaiting', 'raidsLeft', 'resetAt', 'scoutMovesLeft', 'shieldEndsAt', 'streak']);
    expect(res.body.raidsLeft).toBe(3);
  });
});

describe('map and raid rules', () => {
  async function pair(defender: Partial<Record<string, number>> = {}, attacker: Partial<Record<string, number>> = {}) {
    const a = await guest();
    const d = await guest();
    const sector = 500 + Math.floor(Math.random() * 100000);
    const set = (o: Partial<Record<string, number>>) =>
      Object.entries(o)
        .map(([k]) => `${k} = ?`)
        .join(', ');
    await api.db.batch([
      api.db.prepare(`UPDATE players SET sector_id = ?, x = 10, y = 10, newbie_shield_ends_at = 0 ${Object.keys(attacker).length ? ', ' + set(attacker) : ''} WHERE id = ?`)
        .bind(sector, ...Object.values(attacker), a.id),
      api.db.prepare('UPDATE scouts SET sector_id = ?, x = 10, y = 10 WHERE player_id = ?').bind(sector, a.id),
      api.db.prepare(`UPDATE players SET sector_id = ?, x = 10, y = 11, newbie_shield_ends_at = 0 ${Object.keys(defender).length ? ', ' + set(defender) : ''} WHERE id = ?`)
        .bind(sector, ...Object.values(defender), d.id),
    ]);
    return { a, d, sector };
  }
  let n = 0;
  const key = () => `test-key-${Date.now()}-${n++}`;

  it('no self raid', async () => {
    const { a } = await pair();
    const res = await a.client.call<{ error: string }>('POST', '/api/raids', { defenderId: a.id, stance: 'strike', idempotencyKey: key() });
    expect(res.body.error).toBe('self');
  });

  it('newbie-shielded bases cannot be raided, and attacking keeps your newbie shield', async () => {
    const { a, d } = await pair({ newbie_shield_ends_at: Date.now() + 3600_000 }, { newbie_shield_ends_at: Date.now() + 3600_000 });
    const res = await a.client.call<{ error: string }>('POST', '/api/raids', { defenderId: d.id, stance: 'strike', idempotencyKey: key() });
    expect(res.body.error).toBe('shielded');
    const d2 = await guest();
    const ar = await row(a.id);
    await api.db.prepare('UPDATE players SET sector_id = ?, x = 11, y = 10, newbie_shield_ends_at = 0 WHERE id = ?').bind(ar.sector_id, d2.id).run();
    const ok = await a.client.call('POST', '/api/raids', { defenderId: d2.id, stance: 'strike', idempotencyKey: key() });
    expect(ok.status).toBe(200);
    expect(Number((await row(a.id)).newbie_shield_ends_at)).toBeGreaterThan(Date.now());
  });

  it('an 8-hour shield ends when its holder attacks', async () => {
    const { a, d } = await pair({}, { shield_ends_at: Date.now() + 3600_000 });
    const res = await a.client.call('POST', '/api/raids', { defenderId: d.id, stance: 'swarm', idempotencyKey: key() });
    expect(res.status).toBe(200);
    expect(Number((await row(a.id)).shield_ends_at)).toBeLessThanOrEqual(Date.now());
  });

  it('anti-bully: Node Core more than 3 below is refused and no attempt is spent', async () => {
    const { a, d } = await pair({ node_core_lvl: 1 }, { node_core_lvl: 5 });
    const res = await a.client.call<{ error: string; message: string }>('POST', '/api/raids', { defenderId: d.id, stance: 'strike', idempotencyKey: key() });
    expect(res.body.error).toBe('still_growing');
    expect(res.body.message).toBe('That node is still growing. Try a closer match.');
    expect((await a.client.call<Me>('GET', '/api/me')).body.player.raidsLeft).toBe(3);
  });

  it('a base that is not in your Wastes is refused', async () => {
    const { a, d } = await pair();
    await api.db.prepare('UPDATE players SET sector_id = sector_id + 1 WHERE id = ?').bind(d.id).run();
    const res = await a.client.call<{ error: string }>('POST', '/api/raids', { defenderId: d.id, stance: 'strike', idempotencyKey: key() });
    expect(res.body.error).toBe('out_of_range');
  });

  it('3 attempts per reset, then refused; the reset refills raids and scout moves', async () => {
    const { a, sector } = await pair();
    const targets: string[] = [];
    for (let i = 0; i < 4; i++) {
      const t = await guest();
      await api.db.prepare('UPDATE players SET sector_id = ?, x = ?, y = 9, newbie_shield_ends_at = 0 WHERE id = ?').bind(sector, 10, t.id).run();
      await api.db.prepare('UPDATE players SET x = ? WHERE id = ?').bind(i === 0 ? 10 : 9 + i, t.id).run();
      targets.push(t.id);
    }
    await api.db.prepare('UPDATE players SET y = 9, x = 10 WHERE id = ?').bind(targets[0]).run();
    await api.db.prepare('UPDATE players SET raid_camp_lvl = 4, node_core_lvl = 4 WHERE id = ?').bind(a.id).run(); // range 2
    // Each raid spends the troops it drops: give the attacker a fresh army every time.
    const refill = () =>
      api.db
        .prepare("INSERT INTO army (player_id, strike, siege, swarm, queue) VALUES (?, 9, 3, 14, '[]') ON CONFLICT(player_id) DO UPDATE SET strike = 9, siege = 3, swarm = 14, queue = '[]'")
        .bind(a.id)
        .run();
    for (let i = 0; i < 3; i++) {
      await refill();
      await api.db.prepare('UPDATE players SET last_raid_req_at = 0 WHERE id = ?').bind(a.id).run();
      const r = await a.client.call('POST', '/api/raids', { defenderId: targets[i], stance: 'swarm', idempotencyKey: key() });
      expect(r.status).toBe(200);
    }
    await refill();
    await api.db.prepare('UPDATE players SET last_raid_req_at = 0 WHERE id = ?').bind(a.id).run();
    const fourth = await a.client.call<{ error: string }>('POST', '/api/raids', { defenderId: targets[3], stance: 'swarm', idempotencyKey: key() });
    expect(fourth.body.error).toBe('no_attempts');
    await api.db.batch([
      api.db.prepare("UPDATE players SET period_id = '2000-01-01' WHERE id = ?").bind(a.id),
      api.db.prepare("UPDATE scouts SET moves_used = 8, period_id = '2000-01-01' WHERE player_id = ?").bind(a.id),
    ]);
    const me = (await a.client.call<Me>('GET', '/api/me')).body;
    expect(me.player.raidsLeft).toBe(3);
    expect(me.player.scoutMovesLeft).toBe(8);
  });

  it('rate limit: one raid request per 2 seconds', async () => {
    const { a, d, sector } = await pair();
    const d2 = await guest();
    await api.db.prepare('UPDATE players SET sector_id = ?, x = 9, y = 10, newbie_shield_ends_at = 0 WHERE id = ?').bind(sector, d2.id).run();
    expect((await a.client.call('POST', '/api/raids', { defenderId: d.id, stance: 'swarm', idempotencyKey: key() })).status).toBe(200);
    const second = await a.client.call('POST', '/api/raids', { defenderId: d2.id, stance: 'swarm', idempotencyKey: key() });
    expect(second.status).toBe(429);
  });

  it('scout moves one tile, reveals the neighbor mix, and the map hides exact Core', async () => {
    const { a, d } = await pair({ walls_lvl: 3, turrets_lvl: 1 });
    await api.db.prepare('UPDATE players SET y = 12 WHERE id = ?').bind(d.id).run();
    const mv = await a.client.call<{ scout: { x: number; y: number; movesLeft: number }; scouted: string[] }>('POST', '/api/scout/move', { dir: 's' });
    expect(mv.body.scout).toEqual({ x: 10, y: 11, movesLeft: 7 });
    expect(mv.body.scouted).toContain(d.id);
    const map = await a.client.call<{ bases: { id: string; intel: { mix: string; stockpile: string } | null; core?: number }[] }>('GET', '/api/map');
    const seen = map.body.bases.find((b) => b.id === d.id)!;
    expect(seen.intel?.mix).toBe('walls_heavy');
    expect(['light', 'fair', 'heavy']).toContain(seen.intel?.stockpile);
    expect(JSON.stringify(map.body)).not.toMatch(/"core"/);
    const bad = await a.client.call<{ error: string }>('POST', '/api/scout/move', { dir: 'ne' });
    expect(bad.body.error).toBe('bad_direction');
  });

  it('revenge: +10 stance, once, within 24 hours', async () => {
    const { a, d } = await pair({ walls_lvl: 1, turrets_lvl: 1, core: 1000 }, { raid_camp_lvl: 2, node_core_lvl: 2 });
    const first = await a.client.call<{ report: { winner: string } }>('POST', '/api/raids', { defenderId: d.id, stance: 'strike', idempotencyKey: key() });
    expect(first.body.report.winner).toBe('attacker');
    const reports = await d.client.call<{ reports: { raidId: string; revengeAvailable: boolean }[] }>('GET', '/api/reports');
    const rep = reports.body.reports[0]!;
    expect(rep.revengeAvailable).toBe(true);
    // Walls 1 vs turrets 1 is balanced; the defender strikes back with revenge.
    await api.db.prepare('UPDATE players SET newbie_shield_ends_at = 0, shield_ends_at = 0, raid_camp_lvl = 2, node_core_lvl = 2 WHERE id = ?').bind(d.id).run();
    await api.db.prepare('UPDATE scouts SET sector_id = (SELECT sector_id FROM players WHERE id = ?), x = 10, y = 11 WHERE player_id = ?').bind(d.id, d.id).run();
    const rev = await d.client.call<{ report: { revenge: boolean; attack: number } }>('POST', '/api/raids', {
      defenderId: a.id,
      stance: 'swarm',
      revengeRaidId: rep.raidId,
      idempotencyKey: key(),
    });
    expect(rev.status).toBe(200);
    expect(rev.body.report.revenge).toBe(true);
    expect(rev.body.report.attack).toBe(2 * 10 * 125); // swarm on balanced 115 + 10
    await api.db.prepare('UPDATE players SET last_raid_req_at = 0, shield_ends_at = 0 WHERE id IN (?, ?)').bind(a.id, d.id).run();
    const again = await d.client.call<{ error: string }>('POST', '/api/raids', {
      defenderId: a.id,
      stance: 'swarm',
      revengeRaidId: rep.raidId,
      idempotencyKey: key(),
    });
    expect(again.body.error).toBe('no_revenge');
  });

  it('the client cannot send a winner or loot', async () => {
    const { a, d } = await pair({ walls_lvl: 8, turrets_lvl: 8 });
    const res = await a.client.call<{ report: { winner: string; lootCore: number } }>('POST', '/api/raids', {
      defenderId: d.id,
      stance: 'strike',
      idempotencyKey: key(),
      winner: 'attacker',
      lootCore: 99999,
    });
    expect(res.body.report.winner).toBe('defender');
    expect(res.body.report.lootCore).toBe(0);
  });
});

describe('Pulse, producers, shop', () => {
  it('adopting a producer changes the boost, within caps, once per reset', async () => {
    const now = Date.now();
    await api.db.batch([
      api.db.prepare("INSERT OR REPLACE INTO producers_cache VALUES ('big', 'Big Node', 1000000, ?, 0)").bind(now),
      api.db.prepare("INSERT OR REPLACE INTO producers_cache VALUES ('small', 'Small Node', 1000, ?, 0)").bind(now),
    ]);
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET pulse_beacon_lvl = 8 WHERE id = ?').bind(id).run();
    expect((await client.call('POST', '/api/producers/big/adopt')).status).toBe(200);
    const me = (await client.call<Me>('GET', '/api/me')).body;
    expect(me.player.boostBp).toEqual({ producerBp: 500, beaconBp: 350, totalBp: 800 });
    const change = await client.call<{ error: string }>('POST', '/api/producers/small/adopt');
    expect(change.body.error).toBe('once_per_reset');
    const list = await client.call<{ producers: { id: string; boostBp: number }[]; asOf: number }>('GET', '/api/producers');
    expect(list.body.producers.find((p) => p.id === 'small')?.boostBp).toBe(100);
    expect(list.body.asOf).toBeGreaterThan(0);
  });

  it('leaderboards load for players, season and producers', async () => {
    const c = (await guest()).client;
    for (const board of ['pulse', 'season', 'producer']) {
      const res = await c.call<{ rows: unknown[] }>('GET', `/api/leaders?board=${board}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.rows)).toBe(true);
    }
    const pulseBoard = await c.call<{ rows: { id: string }[] }>('GET', '/api/leaders?board=pulse');
    expect(pulseBoard.body.rows.some((r) => r.id.startsWith('bot-'))).toBe(false);
  });

  it('shop buy is 403 while the flags are off', async () => {
    const { client } = await guest();
    const res = await client.call<{ message: string }>('POST', '/api/shop/buy', { packageId: 'core-500' });
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Buying Core with VHP is not open yet.');
  });

  it('free skins unlock and can be equipped; locked ones cannot', async () => {
    const { client, id } = await guest();
    expect((await client.call('POST', '/api/shop/equip', { skinId: 'circuit' })).status).toBe(403);
    await api.db.prepare('UPDATE players SET node_core_lvl = 2, core = 5000 WHERE id = ?').bind(id).run();
    const me = (await client.call<Me>('GET', '/api/me')).body;
    expect((await client.call('POST', '/api/buildings/node_core/upgrade', { revision: me.player.revision })).status).toBe(200);
    await api.db.prepare('UPDATE builds SET done_at = 0 WHERE player_id = ?').bind(id).run(); // the builder finishes
    const shop = await client.call<{ skins: { id: string; unlocked: boolean }[] }>('GET', '/api/shop');
    expect(shop.body.skins.find((s) => s.id === 'circuit')?.unlocked).toBe(true);
    expect((await client.call('POST', '/api/shop/equip', { skinId: 'circuit' })).status).toBe(200);
  });

  it('a streak shield token gives an 8-hour shield', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET streak_shield_tokens = 1, newbie_shield_ends_at = 0 WHERE id = ?').bind(id).run();
    const res = await client.call<{ shieldEndsAt: number }>('POST', '/api/shields/streak');
    expect(res.status).toBe(200);
    expect(res.body.shieldEndsAt - Date.now()).toBeGreaterThan(7.9 * 3600_000);
    expect((await client.call('POST', '/api/shields/streak')).status).toBe(400);
  });
});
