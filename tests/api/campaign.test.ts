import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CAMPAIGN_ENERGY_MAX, WORLD_EVENTS, campaignStage, withEventBonus } from '../../src/game';
import { type LocalApi, startLocalApi } from '../support/local-api';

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
    const r = await client.call<Attack>('POST', '/api/campaign/1/attack', { stance: 'strike' });
    expect(r.status).toBe(200);
    expect(r.body.winner).toBe('attacker');
    expect(r.body.stars).toBe(3);
    const ev = (await client.call<{ event: { id: string } }>('GET', '/api/me')).body.event;
    const gymPct = WORLD_EVENTS.find((e) => e.id === ev.id)!.gymPct;
    expect(r.body.rewardCore).toBe(withEventBonus(campaignStage(1).rewardCore + 2 * Math.floor(campaignStage(1).rewardCore / 4), gymPct));
    expect(r.body.energy).toBe(CAMPAIGN_ENERGY_MAX - 1);
    const again = await client.call('POST', '/api/campaign/1/attack', { stance: 'strike' });
    expect(again.status).toBe(400);
    const camp = (await client.call<Camp>('GET', '/api/campaign')).body;
    expect(camp.stages[0]!.stars).toBe(3);
    expect(camp.stages[1]!.unlocked).toBe(true);
  });

  it('refuses a locked gym, and a loss is free', async () => {
    const { client, id } = await guest();
    expect((await client.call('POST', '/api/campaign/3/attack', { stance: 'strike' })).status).toBe(400);
    // Open gym 5 (1,520 defense), which a level 1 Raid Camp cannot beat.
    for (const s of [1, 2, 3, 4]) {
      await api.db.prepare('INSERT INTO campaign_progress (player_id, stage, stars, at) VALUES (?, ?, 1, 0)').bind(id, s).run();
    }
    const lost = await client.call<Attack>('POST', '/api/campaign/5/attack', { stance: 'swarm' });
    expect(lost.body.winner).toBe('defender');
    expect(lost.body.rewardCore).toBe(0);
    expect(lost.body.energy).toBe(CAMPAIGN_ENERGY_MAX);
  });

  it('runs out of energy after 5 wins', async () => {
    const { client, id } = await guest();
    await api.db.prepare('UPDATE players SET raid_camp_lvl = 8 WHERE id = ?').bind(id).run();
    for (let s = 1; s <= 5; s++) {
      expect((await client.call('POST', `/api/campaign/${s}/attack`, { stance: 'strike' })).status).toBe(200);
    }
    const out = await client.call<{ error: string }>('POST', '/api/campaign/6/attack', { stance: 'strike' });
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
