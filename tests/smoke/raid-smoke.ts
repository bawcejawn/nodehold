// Headless raid smoke test (HARNESS.md). Creates local players, runs two worked troop-drop
// raids through the real POST /api/raids, and checks idempotency. Every raid is a battle the
// server replays: example A wipes out a bare base, example B sends one Mite and is held off.
import assert from 'node:assert/strict';
import type { BattleSetup } from '../../src/game';
import { LOSING_DROPS, bestDrops } from '../support/battles';
import { startLocalApi } from '../support/local-api';

const api = await startLocalApi();
const db = api.db;

async function newGuest() {
  const client = api.client();
  const res = await client.call('POST', '/api/auth/guest');
  assert.equal(res.status, 200, `guest login failed: ${JSON.stringify(res.body)}`);
  const me = await client.call<{ player: { id: string } }>('GET', '/api/me');
  return { client, id: me.body.player.id };
}

/** Put two players side by side with the given levels and stock (test setup only). */
async function setUp(
  attackerId: string,
  defenderId: string,
  a: { camp: number; node: number },
  d: { walls: number; turrets: number; vault: number; node: number; core: number; pulse: number },
  x: number,
) {
  const now = Date.now();
  await db.batch([
    db.prepare('UPDATE players SET sector_id = 99, x = ?, y = 1, raid_camp_lvl = ?, node_core_lvl = ?, newbie_shield_ends_at = 0 WHERE id = ?')
      .bind(x, a.camp, a.node, attackerId),
    db.prepare('UPDATE scouts SET sector_id = 99, x = ?, y = 1 WHERE player_id = ?').bind(x, attackerId),
    db.prepare(
      `UPDATE players SET sector_id = 99, x = ?, y = 2, walls_lvl = ?, turrets_lvl = ?, vault_lvl = ?, node_core_lvl = ?,
         core = ?, pulse = ?, core_updated_at = ?, pulse_updated_at = ?, newbie_shield_ends_at = 0, shield_ends_at = 0 WHERE id = ?`,
    ).bind(x, d.walls, d.turrets, d.vault, d.node, d.core, d.pulse, now, now, defenderId),
    // The worked examples use bare buildings: an empty base layout adds nothing.
    db.prepare("INSERT INTO layouts (player_id, data, at) VALUES (?, '{\"walls\":[],\"turrets\":[]}', ?) ON CONFLICT(player_id) DO NOTHING")
      .bind(defenderId, now),
  ]);
}

async function core(id: string) {
  return (await db.prepare('SELECT core, pulse FROM players WHERE id = ?').bind(id).first<{ core: number; pulse: number }>())!;
}

interface RaidRes {
  ok: boolean;
  replayed: boolean;
  secondChance?: boolean;
  report: { winner: string; stars: number; destruction: number; lootCore: number; lootPulse: number; defenseRewardCore: number };
}

/** A big trained army, so the attacker has troops to drop (test setup only). */
async function arm(id: string) {
  await db
    .prepare("INSERT INTO army (player_id, strike, siege, swarm, queue) VALUES (?, 20, 6, 30, '[]') ON CONFLICT(player_id) DO UPDATE SET strike = 20, siege = 6, swarm = 30, queue = '[]'")
    .bind(id)
    .run();
}

async function plan(client: (typeof a1)['client'], defenderId: string): Promise<BattleSetup> {
  const r = await client.call<{ setup: BattleSetup }>('GET', `/api/raids/plan/${defenderId}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.setup;
}

// ---------- Example A: attacker wins ----------
// Raid Camp 5 against a bare base (Walls 3, Turrets 1, Vault 3, 10,000 Core, 200 Pulse, no layout).
// Vault 3 keeps 34% safe, so 6,600 Core is open: 20% is 1,320, under the 300 x 5 = 1,500 cap.
// 132 Pulse is open: 8% is 10, under the 10 x 5 = 50 cap. 100% destroyed pays all of it.
const a1 = await newGuest();
const d1 = await newGuest();
await setUp(a1.id, d1.id, { camp: 5, node: 5 }, { walls: 3, turrets: 1, vault: 3, node: 5, core: 10_000, pulse: 200 }, 1);
const beforeA = await core(a1.id);
const beforeD = await core(d1.id);
await arm(a1.id);
const raidA = { defenderId: d1.id, drops: bestDrops(await plan(a1.client, d1.id)), idempotencyKey: 'smoke-example-a-0001' };
const resA = await a1.client.call<RaidRes>('POST', '/api/raids', raidA);
assert.equal(resA.status, 200, JSON.stringify(resA.body));
assert.equal(resA.body.report.winner, 'attacker');
assert.equal(resA.body.report.stars, 3);
assert.equal(resA.body.report.destruction, 100);
assert.equal(resA.body.report.lootCore, 1320);
assert.equal(resA.body.report.lootPulse, 10);
const afterA = await core(a1.id);
const afterD = await core(d1.id);
// The attacker also gets a league bonus on top (0% in the first league) and a little idle income.
assert.ok(afterA.core - beforeA.core >= 1320 && afterA.core - beforeA.core < 1330, 'attacker gained 1,320 Core');
assert.ok(afterA.pulse - beforeA.pulse >= 10 && afterA.pulse - beforeA.pulse <= 11, 'attacker gained 10 Pulse');
assert.equal(beforeD.core - afterD.core, 1320, 'defender lost exactly 1,320 Core');
assert.equal(beforeD.pulse - afterD.pulse, 10, 'defender lost exactly 10 Pulse');
const armyAfter = await db.prepare('SELECT strike, siege, swarm FROM army WHERE player_id = ?').bind(a1.id).first<{ strike: number; siege: number; swarm: number }>();
const dropped = raidA.drops.reduce((n, d) => n + d.n, 0);
assert.equal(56 - (armyAfter!.strike + armyAfter!.siege + armyAfter!.swarm), dropped, 'the dropped troops were spent');
console.log('ok  example A: 3 stars, 1,320 Core and 10 Pulse, troops spent');

// ---------- Idempotency: the same key does not pay twice ----------
const replay = await a1.client.call<RaidRes>('POST', '/api/raids', raidA);
assert.equal(replay.status, 200);
assert.equal(replay.body.replayed, true);
assert.equal(replay.body.report.lootCore, 1320);
const afterReplay = await core(a1.id);
assert.equal(afterReplay.core, afterA.core, 'replay did not pay again');
const raidsCount = await db.prepare('SELECT COUNT(*) AS n FROM raids WHERE idempotency_key = ?').bind(raidA.idempotencyKey).first<{ n: number }>();
assert.equal(raidsCount?.n, 1);
console.log('ok  idempotency: same key returns the first report and pays once');

// Defender is now shielded for 8 hours and has a report with Revenge.
const shielded = await a1.client.call<{ error: string }>('POST', '/api/raids', { ...raidA, idempotencyKey: 'smoke-example-a-0002' });
assert.ok(shielded.status === 400 || shielded.status === 429, 'second raid on a shielded base is rejected');
const reports = await d1.client.call<{ reports: { role: string; revengeAvailable: boolean }[] }>('GET', '/api/reports');
assert.equal(reports.body.reports[0]?.role, 'defender');
assert.equal(reports.body.reports[0]?.revengeAvailable, true);
console.log('ok  defender shielded, defender report shows Revenge');

// ---------- Example B: defender wins ----------
const a2 = await newGuest();
const d2 = await newGuest();
await setUp(a2.id, d2.id, { camp: 3, node: 4 }, { walls: 4, turrets: 2, vault: 4, node: 4, core: 1000, pulse: 200 }, 5);
const beforeB = await core(d2.id);
await arm(a2.id);
// No drops at all is refused: every raid is a battle.
const noDrops = await a2.client.call<{ error: string }>('POST', '/api/raids', { defenderId: d2.id, stance: 'strike', drops: 'none', idempotencyKey: 'smoke-example-b-0000' });
assert.equal(noDrops.status, 400);
// One lone Mite cannot take a star: the defender holds and earns its reward (Walls 4 and Turrets 2 pay 120).
const resB = await a2.client.call<RaidRes>('POST', '/api/raids', { defenderId: d2.id, drops: LOSING_DROPS, idempotencyKey: 'smoke-example-b-0001' });
assert.equal(resB.status, 200, JSON.stringify(resB.body));
assert.equal(resB.body.report.winner, 'defender');
assert.equal(resB.body.report.stars, 0);
assert.equal(resB.body.report.lootCore, 0);
assert.equal(resB.body.report.defenseRewardCore, 120);
const afterB = await core(d2.id);
assert.ok(afterB.core - beforeB.core >= 120 && afterB.core - beforeB.core < 125, 'defender reward 120 Core');
const me2 = await a2.client.call<{ player: { raidsLeft: number } }>('GET', '/api/me');
assert.equal(resB.body.secondChance, true, 'first lost raid of the day is a second chance');
assert.equal(me2.body.player.raidsLeft, 3, 'second chance: the attempt is kept');
console.log('ok  example B: defender wins, reward 120 Core, second chance keeps the attempt');

await api.dispose();
console.log('smoke: all raid checks passed');
