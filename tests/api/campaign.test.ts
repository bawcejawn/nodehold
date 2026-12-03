import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CAMPAIGN_ENERGY_MAX, WORLD_EVENTS, buildWorld, campaignStage, withEventBonus } from '../../src/game';
import { type LocalApi, startLocalApi } from '../support/local-api';
import { LOSING_DROPS, bestDrops } from '../support/battles';
import type { BattleSetup } from '../../src/game';

type Client = ReturnType<LocalApi['client']>;
async function win(client: Client, stage: number) {
  const plan = (await client.call<{ setup: BattleSetup }>('GET', `/api/campaign/${stage}/plan`)).body;
  return client.call<Attack & { error?: string }>('POST', `/api/campaign/${stage}/attack`, { drops: bestDrops(plan.setup) });
}

let api: LocalApi;
beforeAll(async () => {
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.dispose();
});

interface Camp {
  stages: { stage: number; stars: number; unlocked: boolean }[];
  energy: number;
  shards: { index: number; x: number; y: number }[];
  openGates: number;
}
interface Attack {
  winner: string;
  stars: number;
  bestStars: number;
  rewardCore: number;
  coreKept: number;
  energy: number;
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<{ player: { id: string; core: number } }>('GET', '/api/me')).body;
  return { client, id: me.player.id };
}

describe('node gyms', () => {
  it('a new player has gym 1 open, full energy and 12 shards', async () => {
    const { client } = await guest();
    const r = (await client.call<Camp>('GET', '/api/campaign')).body;
    expect(r.energy).toBe(CAMPAIGN_ENERGY_MAX);
    expect(r.stages[0]).toMatchObject({ stage: 1, stars: 0, unlocked: true });
    expect(r.stages[1]!.unlocked).toBe(false);
    expect(r.shards).toHaveLength(12);
    expect(r.openGates).toBe(0);
  });

  it('a win pays new stars once and spends energy; the next gym opens', async () => {
    const { client } = await guest();
    const r = await win(client, 1);
    expect(r.status).toBe(200);
    expect(r.body.winner).toBe('attacker');
    expect(r.body.stars).toBe(3);
    const ev = (await client.call<{ event: { id: string } }>('GET', '/api/me')).body.event;
    const gymPct = WORLD_EVENTS.find((e) => e.id === ev.id)!.gymPct;
    expect(r.body.rewardCore).toBe(withEventBonus(campaignStage(1).rewardCore + 2 * Math.floor(campaignStage(1).rewardCore / 4), gymPct));
    expect(r.body.energy).toBe(CAMPAIGN_ENERGY_MAX - 1);
    const again = await win(client, 1);
    expect(again.status).toBe(400);
    const camp = (await client.call<Camp>('GET', '/api/campaign')).body;
    expect(camp.stages[0]!.stars).toBe(3);
    expect(camp.stages[1]!.unlocked).toBe(true);
  });

  it('refuses a locked gym, and a loss is free', async () => {
    const { client, id } = await guest();
    expect((await client.call('POST', '/api/campaign/3/attack', { drops: LOSING_DROPS })).status).toBe(400);
    // Open gym 5 and send one Mite: it cannot win.
    for (const s of [1, 2, 3, 4]) {
      await api.db.prepare('INSERT INTO campaign_progress (player_id, stage, stars, at) VALUES (?, ?, 1, 0)').bind(id, s).run();
    }
    const lost = await client.call<Attack>('POST', '/api/campaign/5/attack', { drops: LOSING_DROPS });
    expect(lost.body.winner).toBe('defender');
    expect(lost.body.rewardCore).toBe(0);
    expect(lost.body.energy).toBe(CAMPAIGN_ENERGY_MAX);
  });

  it('refuses a gym your scout could not have walked to yet', async () => {
    const { client, id } = await guest();
    const far = buildWorld().gyms[39]!;
    await api.db.prepare('INSERT INTO world_pos (player_id, x, y, at) VALUES (?, ?, ?, ?)').bind(id, far.x, far.y, Date.now()).run();
    const r = await win(client, 1);
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('too_fast');
  });

  it('rejects drops it did not lend you', async () => {
    const { client } = await guest();
    const r = await client.call<{ error: string }>('POST', '/api/campaign/1/attack', { drops: [{ kind: 'siege', x: -1, y: 3, n: 99, at: 0 }] });
    expect(r.status).toBe(400);
    expect((await client.call('POST', '/api/campaign/1/attack', {})).status).toBe(400);
  });

  it('runs out of energy after 5 wins', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET raid_camp_lvl = 8 WHERE id = ?').bind(id).run();
    for (let s = 1; s <= 5; s++) {
      expect((await win(client, s)).status).toBe(200);
    }
    const out = await win(client, 6);
    expect(out.status).toBe(400);
  });
});

describe('data shards', () => {
  it('pays once per shard per day and refuses a shard behind a gate', async () => {
    const { client } = await guest();
    const camp = (await client.call<Camp>('GET', '/api/campaign')).body;
    const first = camp.shards[0]!;
    const r = await client.call<{ coreKept: number }>('POST', `/api/world/shards/${first.index}/collect`);
    expect(r.status).toBe(200);
    expect(r.body.coreKept).toBeGreaterThan(0);
    expect((await client.call('POST', `/api/world/shards/${first.index}/collect`)).status).toBe(400);
    const after = (await client.call<Camp>('GET', '/api/campaign')).body;
    expect(after.shards).toHaveLength(11);
    expect((await client.call('POST', '/api/world/shards/11/collect')).status).toBe(400);
  });
});
