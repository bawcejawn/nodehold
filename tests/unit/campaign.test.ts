import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_ENERGY_MAX,
  CAMPAIGN_ENERGY_MS,
  CAMPAIGN_STAGES,
  STANCES,
  WORLD_H,
  WORLD_W,
  ZONE_COUNT,
  buildWorld,
  campaignEnergy,
  campaignReward,
  campaignStage,
  findPath,
  openGateCount,
  resolveCampaign,
  shardSpots,
  spendCampaignEnergy,
  stageUnlocked,
  tileAt,
  walkable,
  zoneOf,
} from '../../src/game';

describe('campaign stages', () => {
  it('every gym can be beaten with a max Raid Camp, and stage 1 with level 1', () => {
    for (let s = 1; s <= CAMPAIGN_STAGES; s++) {
      expect(STANCES.some((st) => resolveCampaign(8, st, s).winner === 'attacker')).toBe(true);
    }
    expect(STANCES.every((st) => resolveCampaign(1, st, 1).winner === 'attacker')).toBe(true);
  });

  it('gets harder, has a warden every 10 stages and unique names', () => {
    const names = new Set<string>();
    for (let s = 2; s <= CAMPAIGN_STAGES; s++) {
      expect(campaignStage(s).defense).toBeGreaterThan(campaignStage(1).defense);
      names.add(campaignStage(s).name);
    }
    expect(names.size).toBe(CAMPAIGN_STAGES - 1);
    expect(campaignStage(10).boss).toBe(true);
    expect(campaignStage(11).boss).toBe(false);
  });

  it('pays the first win once, and a quarter more for each new star', () => {
    const s = campaignStage(5);
    expect(campaignReward(5, 0, 1)).toEqual({ core: s.rewardCore, pulse: s.rewardPulse });
    expect(campaignReward(5, 0, 3)).toEqual({ core: s.rewardCore + 2 * Math.floor(s.rewardCore / 4), pulse: s.rewardPulse + 2 });
    expect(campaignReward(5, 1, 2)).toEqual({ core: Math.floor(s.rewardCore / 4), pulse: 1 });
    expect(campaignReward(5, 2, 2)).toEqual({ core: 0, pulse: 0 });
  });

  it('opens a gym once the one before it has a star', () => {
    expect(stageUnlocked(1, new Map())).toBe(true);
    expect(stageUnlocked(2, new Map())).toBe(false);
    expect(stageUnlocked(2, new Map([[1, 1]]))).toBe(true);
    expect(stageUnlocked(41, new Map())).toBe(false);
  });
});

describe('gym energy', () => {
  it('starts full, refills one every 20 minutes and keeps partial progress', () => {
    expect(campaignEnergy(null, 1000)).toEqual({ energy: CAMPAIGN_ENERGY_MAX, nextAt: null });
    const s1 = spendCampaignEnergy(null, 0);
    expect(s1).toEqual({ energy: CAMPAIGN_ENERGY_MAX - 1, at: 0 });
    expect(campaignEnergy(s1, CAMPAIGN_ENERGY_MS - 1).energy).toBe(CAMPAIGN_ENERGY_MAX - 1);
    expect(campaignEnergy(s1, CAMPAIGN_ENERGY_MS).energy).toBe(CAMPAIGN_ENERGY_MAX);
    const empty = { energy: 0, at: 0 };
    expect(spendCampaignEnergy(empty, 10)).toBeNull();
    const t = CAMPAIGN_ENERGY_MS + 5000;
    expect(spendCampaignEnergy(empty, t)).toEqual({ energy: 0, at: CAMPAIGN_ENERGY_MS });
    expect(campaignEnergy({ energy: 0, at: CAMPAIGN_ENERGY_MS }, t).nextAt).toBe(2 * CAMPAIGN_ENERGY_MS);
  });
});

describe('the Wastes map', () => {
  const w = buildWorld();
  it('has a gym for every stage, in its own zone, reachable once earlier gates open', () => {
    expect(w.gyms).toHaveLength(CAMPAIGN_STAGES);
    w.gyms.forEach((g, i) => {
      const zone = Math.floor(i / 10);
      expect(zoneOf(g.y)).toBe(zone);
      expect(tileAt(w, g.x, g.y)).toBe('gym');
      expect(findPath(w, w.start, g, zone)).not.toBeNull();
    });
  });

  it('keeps each zone closed until its warden falls', () => {
    const top = w.gyms[CAMPAIGN_STAGES - 1]!;
    expect(findPath(w, w.start, top, 0)).toBeNull();
    expect(openGateCount(new Map([[10, 1], [20, 1]]))).toBe(2);
    expect(openGateCount(new Map([[20, 1]]))).toBe(0);
    expect(walkable(w, w.gates[0]!.x, w.gates[0]!.y, 0)).toBe(false);
    expect(walkable(w, w.gates[0]!.x, w.gates[0]!.y, 1)).toBe(true);
  });

  it('closes the edges and starts on open ground', () => {
    for (let x = 0; x < WORLD_W; x++) expect(walkable(w, x, 0, ZONE_COUNT)).toBe(false);
    for (let y = 0; y < WORLD_H; y++) expect(walkable(w, 0, y, ZONE_COUNT)).toBe(false);
    expect(walkable(w, w.start.x, w.start.y, 0)).toBe(true);
  });

  it('hides 3 reachable shards per zone, the same for everyone, moving each day', () => {
    const a = shardSpots(20500);
    expect(a).toEqual(shardSpots(20500));
    expect(a).toHaveLength(12);
    expect(new Set(a.map((p) => `${p.x},${p.y}`)).size).toBe(12);
    expect(a.map((p) => zoneOf(p.y))).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3]);
    for (const p of a) expect(findPath(w, w.start, p, zoneOf(p.y))).not.toBeNull();
    expect(shardSpots(20501)).not.toEqual(a);
  });
});
