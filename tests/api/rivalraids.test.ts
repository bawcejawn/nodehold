import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dueRivalRaids, rivalSlot } from '../../src/game';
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


/** A fresh sector with you at (10,10) and the given neighbours at (10 + dx, 10). */
async function sector(n: number) {
  const me = await guest();
  const s = 600000 + Math.floor(Math.random() * 90000);
  await api.db.prepare('UPDATE players SET sector_id = ?, x = 10, y = 10, newbie_shield_ends_at = 0 WHERE id = ?').bind(s, me.id).run();
  const others: string[] = [];
  for (let i = 1; i <= n; i++) {
    const o = await guest();
    await api.db.prepare('UPDATE players SET sector_id = ?, x = ?, y = 10, newbie_shield_ends_at = 0 WHERE id = ?').bind(s, 10 + i, o.id).run();
    others.push(o.id);
  }
  return { me, others };
}

const HOUR = 3_600_000;

/** A node next to two rival crews, old enough to be raided, with its sync point a day back. */
async function target() {
  for (let tries = 0; tries < 20; tries++) {
    const { me, others } = await sector(2);
    const now = Date.now();
    const back = rivalSlot(now) - 3;
    if (dueRivalRaids(me.id, back, now).raids.length === 0) continue;
    for (const o of others) await api.db.prepare('UPDATE players SET is_bot = 1 WHERE id = ?').bind(o).run();
    await api.db
      .prepare('UPDATE players SET created_at = created_at - ?, newbie_shield_ends_at = 0, shield_ends_at = 0, core = 1500 WHERE id = ?')
      .bind(48 * HOUR, me.id)
      .run();
    await api.db.prepare('INSERT INTO rival_sync (player_id, slot) VALUES (?, ?)').bind(me.id, back).run();
    return { me, others };
  }
  throw new Error('no raid plans found');
}

describe('rival crews', () => {
  it('a first sync only sets the starting point', async () => {
    const { me } = await sector(1);
    const r = await me.client.call<{ raids: number }>('POST', '/api/rivals/sync');
    expect(r.body.raids).toBe(0);
    const row = await api.db.prepare('SELECT slot FROM rival_sync WHERE player_id = ?').bind(me.id).first<{ slot: number }>();
    expect(row?.slot).toBe(rivalSlot(Date.now()));
  });

  it('due raids land once, with reports, and a second sync adds nothing', async () => {
    const { me, others } = await target();
    const r = await me.client.call<{ raids: number }>('POST', '/api/rivals/sync');
    expect(r.status).toBe(200);
    expect(r.body.raids).toBeGreaterThan(0);
    const reports = (await me.client.call<{ reports: { role: string; opponentId: string; lootPulse: number }[] }>('GET', '/api/reports')).body.reports;
    expect(reports.length).toBe(r.body.raids);
    for (const rep of reports) {
      expect(rep.role).toBe('defender');
      expect(others).toContain(rep.opponentId);
      expect(rep.lootPulse).toBe(0);
    }
    const crew = await api.db.prepare('SELECT node_core_lvl FROM players WHERE id = ?').bind(reports[0]!.opponentId).first<{ node_core_lvl: number }>();
    const mine = await api.db.prepare('SELECT node_core_lvl FROM players WHERE id = ?').bind(me.id).first<{ node_core_lvl: number }>();
    expect(crew!.node_core_lvl).toBeGreaterThanOrEqual(mine!.node_core_lvl);
    const again = await me.client.call<{ raids: number }>('POST', '/api/rivals/sync');
    expect(again.body.raids).toBe(0);
    const rv = (await me.client.call<{ nemesis: { id: string } | null; ladder: { house: boolean }[] }>('GET', '/api/rivals')).body;
    expect(rv.ladder.some((x) => x.house)).toBe(true);
    const lost = await api.db.prepare("SELECT COUNT(*) AS n FROM raids WHERE defender_id = ? AND winner = 'attacker'").bind(me.id).first<{ n: number }>();
    if ((lost?.n ?? 0) > 0) expect(others).toContain(rv.nemesis?.id);
  });

  it('crew raids are real battles on your layout that you can watch', async () => {
    const { me } = await target();
    const r = await me.client.call<{ raids: number }>('POST', '/api/rivals/sync');
    expect(r.body.raids).toBeGreaterThan(0);
    const reports = (
      await me.client.call<{ reports: { raidId: string; winner: string; stars?: number; destruction?: number; from?: string; trophies?: number }[] }>('GET', '/api/reports')
    ).body.reports;
    for (const rep of reports) {
      expect(rep.stars).toBeGreaterThanOrEqual(0);
      expect(rep.winner).toBe(rep.stars! > 0 ? 'attacker' : 'defender');
      expect(['west', 'south', 'east', 'north']).toContain(rep.from);
      expect(typeof rep.trophies).toBe('number');
      const b = await me.client.call<{ battle: { setup: { structures: unknown[] }; drops: { at?: number }[] } | null }>('GET', `/api/raids/${rep.raidId}/battle`);
      expect(b.body.battle?.setup.structures.length).toBeGreaterThan(0);
      expect(b.body.battle?.drops.every((d) => typeof d.at === 'number')).toBe(true);
    }
  });

  it('the layout test tries every side and never writes', async () => {
    const { me } = await sector(0);
    const lay = (await me.client.call<{ layout: { walls: unknown[]; turrets: unknown[] } }>('GET', '/api/me')).body.layout;
    const before = await api.db.prepare('SELECT revision FROM players WHERE id = ?').bind(me.id).first<{ revision: number }>();
    const r = await me.client.call<{ sides: { side: string; stars: number }[]; worst: string; battle: { drops: unknown[] } }>('POST', '/api/layout/test', {
      walls: lay.walls,
      turrets: lay.turrets,
    });
    expect(r.status).toBe(200);
    expect(r.body.sides.map((x) => x.side).sort()).toEqual(['east', 'north', 'south', 'west']);
    expect(r.body.battle.drops.length).toBeGreaterThan(0);
    const after = await api.db.prepare('SELECT revision FROM players WHERE id = ?').bind(me.id).first<{ revision: number }>();
    expect(after?.revision).toBe(before?.revision);
    const bad = await me.client.call('POST', '/api/layout/test', { walls: [{ x: 3, y: 3 }], turrets: [] });
    expect(bad.status).toBe(400);
  });

  it('a shield keeps rival crews away', async () => {
    const { me } = await target();
    await api.db.prepare('UPDATE players SET newbie_shield_ends_at = ? WHERE id = ?').bind(Date.now() + HOUR, me.id).run();
    const r = await me.client.call<{ raids: number }>('POST', '/api/rivals/sync');
    expect(r.body.raids).toBe(0);
  });
});
