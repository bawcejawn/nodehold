import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LocalApi, startLocalApi } from '../support/local-api';
import { LOSING_DROPS, bestDrops } from '../support/battles';
import { drillSetup } from '../../src/game';

let api: LocalApi;
beforeAll(async () => {
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.dispose();
});

interface Mission {
  index: number;
  id: string;
  goal: number;
  progress: number;
  done: boolean;
  claimed: boolean;
  rewardCore: number;
}
interface Me {
  drillDone: boolean;
  daily: {
    missions: Mission[];
    bonus: { index: number; ready: boolean; claimed: boolean; rewardCore: number };
    counters: Record<string, number>;
  };
  periodId: string;
  player: { id: string; core: number; pulse: number; revision: number; levels: Record<string, number> };
}

async function guest() {
  const client = api.client();
  await client.call('POST', '/api/auth/guest');
  const me = (await client.call<Me>('GET', '/api/me')).body;
  return { client, id: me.player.id, me };
}
const getMe = async (c: Awaited<ReturnType<typeof guest>>['client']) => (await c.call<Me>('GET', '/api/me')).body;

describe('training drill', () => {
  it('a lost practice battle pays nothing; a win pays 150 Core once', async () => {
    const { client } = await guest();
    let me = await getMe(client);
    expect(me.drillDone).toBe(false);

    const lost = await client.call<{ winner: string; stars: number; rewardCore: number }>('POST', '/api/drill', {
      drops: LOSING_DROPS,
      revision: me.player.revision,
    });
    expect(lost.body.winner).toBe('defender');
    expect(lost.body.stars).toBe(0);
    expect(lost.body.rewardCore).toBe(0);

    const won = await client.call<{ winner: string; rewardCore: number; firstWin: boolean }>('POST', '/api/drill', {
      drops: bestDrops(drillSetup()),
      revision: me.player.revision,
    });
    expect(won.body.winner).toBe('attacker');
    expect(won.body.firstWin).toBe(true);
    expect(won.body.rewardCore).toBe(150);
    me = await getMe(client);
    expect(me.drillDone).toBe(true);
    expect(me.player.core).toBeGreaterThanOrEqual(350);

    const again = await client.call<{ winner: string; rewardCore: number }>('POST', '/api/drill', { drops: bestDrops(drillSetup()), revision: me.player.revision });
    expect(again.body.winner).toBe('attacker');
    expect(again.body.rewardCore).toBe(0);
  });

  it('the drill never spends a raid attempt', async () => {
    const { client, me } = await guest();
    await client.call('POST', '/api/drill', { drops: bestDrops(drillSetup()), revision: me.player.revision });
    const after = await client.call<{ player: { raidsLeft: number } }>('GET', '/api/me');
    expect(after.body.player.raidsLeft).toBe(3);
  });
});

describe('daily missions', () => {
  it('four missions a day, with progress from upgrades', async () => {
    const { client, id } = await guest();
    let me = await getMe(client);
    expect(me.daily.missions).toHaveLength(4);
    const upgrade = me.daily.missions.find((m) => m.id.startsWith('upgrade'))!;
    expect(upgrade.progress).toBe(0);

    await api.db.prepare('UPDATE players SET core = 5000 WHERE id = ?').bind(id).run();
    me = await getMe(client);
    await client.call('POST', '/api/buildings/node_core/upgrade', { revision: me.player.revision });
    await api.db.prepare('UPDATE players SET last_upgrade_at = 0 WHERE id = ?').bind(id).run();
    me = await getMe(client);
    await client.call('POST', '/api/buildings/generator/upgrade', { revision: me.player.revision });
    me = await getMe(client);
    const after = me.daily.missions.find((m) => m.id === upgrade.id)!;
    expect(after.progress).toBe(upgrade.goal);
    expect(after.done).toBe(true);
    expect(me.daily.counters.upgrades).toBe(2);
  });

  it('claims pay once, an unfinished mission cannot be claimed, and the bonus needs all four', async () => {
    const { client, id } = await guest();
    let me = await getMe(client);
    const notDone = await client.call<{ error: string }>('POST', '/api/missions/0/claim', { revision: me.player.revision });
    expect(notDone.status).toBe(400);
    expect(notDone.body.error).toBe('not_done');

    // Fill every counter for today.
    await api.db
      .prepare(
        'INSERT INTO daily_progress (player_id, period_id, upgrades, moves, scouted, raids, wins, counter_wins) VALUES (?, ?, 9, 9, 9, 9, 9, 9)',
      )
      .bind(id, me.periodId)
      .run();
    const bonusEarly = await client.call<{ error: string }>('POST', '/api/missions/4/claim', { revision: me.player.revision });
    expect(bonusEarly.body.error).toBe('not_done');

    const startCore = me.player.core;
    const startPulse = me.player.pulse;
    for (let i = 0; i < 4; i++) {
      me = await getMe(client);
      const r = await client.call<{ core: number; pulse: number }>('POST', `/api/missions/${i}/claim`, { revision: me.player.revision });
      expect(r.status).toBe(200);
      expect(r.body.core).toBe(100);
      expect(r.body.pulse).toBe(2);
    }
    me = await getMe(client);
    const twice = await client.call<{ error: string }>('POST', '/api/missions/0/claim', { revision: me.player.revision });
    expect(twice.body.error).toBe('claimed');
    expect(me.daily.bonus.ready).toBe(true);
    const bonus = await client.call<{ core: number }>('POST', '/api/missions/4/claim', { revision: me.player.revision });
    expect(bonus.status).toBe(200);
    expect(bonus.body.core).toBe(250);
    me = await getMe(client);
    expect(me.daily.bonus.claimed).toBe(true);
    expect(me.player.core).toBeGreaterThanOrEqual(startCore + 650);
    expect(me.player.pulse).toBeGreaterThanOrEqual(startPulse + 13);
  });

  it('an unknown mission number is refused', async () => {
    const { client, me } = await guest();
    const r = await client.call<{ error: string }>('POST', '/api/missions/9/claim', { revision: me.player.revision });
    expect(r.body.error).toBe('unknown');
  });
});
