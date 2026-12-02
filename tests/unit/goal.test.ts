import { describe, expect, it } from 'vitest';
import { type GoalInput, bestAttack, nextGoal } from '../../src/game';

const zero = { strike: 0, siege: 0, swarm: 0 };
const base: GoalInput = {
  modsPending: 0,
  rankPending: 0,
  missionsReady: 0,
  core: 0,
  raidCampLevel: 1,
  nodeCoreLevel: 1,
  attackPct: zero,
  raidsLeft: 0,
  unitReady: null,
  upgrade: null,
  world: null,
};
const gym = (defense: number) => ({ stage: 3, name: 'Silt Bastion', defense, mix: 'walls_heavy' as const, x: 5, y: 70 });
const world = { energy: 5, nextGym: null, stray: null, shard: null, shardsLeft: 0 };

describe('next goal', () => {
  it('puts choices and rewards first', () => {
    expect(nextGoal({ ...base, modsPending: 1, rankPending: 2 }).id).toBe('mod');
    expect(nextGoal({ ...base, rankPending: 2, missionsReady: 1 }).id).toBe('rank');
    expect(nextGoal({ ...base, missionsReady: 1 }).id).toBe('missions');
  });

  it('sends you to a stray, then a gym you can beat, with a walk target', () => {
    const g1 = nextGoal({ ...base, world: { ...world, stray: { name: 'Mite Swarm', x: 9, y: 74 }, nextGym: gym(600) } });
    expect(g1).toMatchObject({ id: 'stray', screen: 'world', target: { x: 9, y: 74 } });
    const g2 = nextGoal({ ...base, world: { ...world, nextGym: gym(600) } });
    expect(g2).toMatchObject({ id: 'gym', screen: 'world', target: { x: 5, y: 70 } });
  });

  it('says which Raid Camp level a gym needs when you can afford it', () => {
    const g = nextGoal({ ...base, core: 500, nodeCoreLevel: 2, world: { ...world, nextGym: gym(1600) } });
    expect(g).toMatchObject({ id: 'camp', screen: 'base' });
    expect(g.text).toContain('level 2');
  });

  it('falls back to shards, upgrades, raids and finally waiting', () => {
    expect(nextGoal({ ...base, world: { ...world, energy: 0, nextGym: gym(600), shard: { x: 3, y: 70 }, shardsLeft: 2 } }).id).toBe('shard');
    expect(nextGoal({ ...base, upgrade: { name: 'Walls' } }).id).toBe('upgrade');
    const raid = nextGoal({ ...base, raidsLeft: 2, raidTarget: { name: 'Relay Outpost', x: 5, y: 70 } });
    expect(raid.id).toBe('raid');
    expect(raid.screen).toBe('world');
    expect(raid.target).toEqual({ x: 5, y: 70 });
    expect(nextGoal({ ...base, raidsLeft: 2, raidTarget: null }).id).toBe('wait');
    expect(nextGoal(base).id).toBe('wait');
  });

  it('counts mod and unit bonuses in the best attack', () => {
    expect(bestAttack(1, 'walls_heavy', zero)).toBe(1250);
    expect(bestAttack(1, 'walls_heavy', { ...zero, strike: 10 })).toBe(1375);
  });
});
