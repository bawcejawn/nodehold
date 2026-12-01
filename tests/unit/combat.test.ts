import { describe, expect, it } from 'vitest';
import { defenseMix, lootPercent, resolveRaid, stancePct, strengthHint } from '../../src/game';

describe('worked example A (attacker wins)', () => {
  const outcome = resolveRaid({
    attackerRaidCampLevel: 5,
    stance: 'strike',
    revenge: false,
    defenderWallsLevel: 3,
    defenderTurretsLevel: 1,
    defenderCore: 10_000,
    defenderPulse: 200,
    defenderProtectPct: 34,
  });

  it('matches the outline exactly', () => {
    expect(outcome.mix).toBe('walls_heavy');
    expect(outcome.attack).toBe(6250);
    expect(outcome.defense).toBe(2600);
    expect(outcome.winner).toBe('attacker');
    expect(outcome.lootPct).toBe(17);
    expect(outcome.lootCore).toBe(1000);
    expect(outcome.lootPulse).toBe(10);
    expect(outcome.defenseRewardCore).toBe(0);
  });
});

describe('worked example B (defender wins)', () => {
  const outcome = resolveRaid({
    attackerRaidCampLevel: 3,
    stance: 'strike',
    revenge: false,
    defenderWallsLevel: 4,
    defenderTurretsLevel: 2,
    defenderCore: 5000,
    defenderPulse: 200,
    defenderProtectPct: 36,
  });

  it('matches the outline exactly', () => {
    expect(outcome.attack).toBe(3750);
    expect(outcome.defense).toBe(4000);
    expect(outcome.winner).toBe('defender');
    expect(outcome.lootCore).toBe(0);
    expect(outcome.lootPulse).toBe(0);
    expect(outcome.defenseRewardCore).toBe(120);
  });
});

describe('stances', () => {
  it('classifies the defense mix', () => {
    expect(defenseMix(3, 1)).toBe('walls_heavy');
    expect(defenseMix(1, 3)).toBe('turrets_heavy');
    expect(defenseMix(2, 1)).toBe('balanced');
    expect(defenseMix(2, 3)).toBe('balanced');
  });

  it('uses the stance table', () => {
    expect(stancePct('strike', 'walls_heavy')).toBe(125);
    expect(stancePct('siege', 'walls_heavy')).toBe(85);
    expect(stancePct('siege', 'turrets_heavy')).toBe(125);
    expect(stancePct('swarm', 'balanced')).toBe(115);
  });

  it('revenge adds 10 percent', () => {
    expect(stancePct('strike', 'walls_heavy', true)).toBe(135);
  });

  it('a tie goes to the defender', () => {
    // Camp 2, Strike vs balanced Walls 2 / Turrets 1: attack 2,000, defense 2,000.
    const tie = resolveRaid({
      attackerRaidCampLevel: 2,
      stance: 'strike',
      revenge: false,
      defenderWallsLevel: 2,
      defenderTurretsLevel: 1,
      defenderCore: 1000,
      defenderPulse: 100,
      defenderProtectPct: 30,
    });
    expect(tie.attack).toBe(2000);
    expect(tie.defense).toBe(2000);
    expect(tie.winner).toBe('defender');
    expect(tie.defenseRewardCore).toBe(60);
  });
});

describe('loot', () => {
  it('loot percent stays within 10..20', () => {
    expect(lootPercent(2601, 2600)).toBe(10);
    expect(lootPercent(100_000, 2600)).toBe(20);
  });

  it('loot is capped at 200 Core and 10 Pulse per Raid Camp level', () => {
    const o = resolveRaid({
      attackerRaidCampLevel: 2,
      stance: 'strike',
      revenge: false,
      defenderWallsLevel: 1,
      defenderTurretsLevel: 1,
      defenderCore: 50_000,
      defenderPulse: 100_000,
      defenderProtectPct: 30,
    });
    expect(o.winner).toBe('attacker');
    expect(o.lootCore).toBe(400);
    expect(o.lootPulse).toBe(20);
  });

  it('is deterministic', () => {
    const input = {
      attackerRaidCampLevel: 4,
      stance: 'siege' as const,
      revenge: false,
      defenderWallsLevel: 1,
      defenderTurretsLevel: 3,
      defenderCore: 3000,
      defenderPulse: 150,
      defenderProtectPct: 36,
    };
    expect(resolveRaid(input)).toEqual(resolveRaid(input));
  });
});

describe('strength hint', () => {
  it('describes camp vs defense without loot numbers', () => {
    expect(strengthHint(6250, 2600)).toBe('stronger');
    expect(strengthHint(3750, 4000)).toBe('even');
    expect(strengthHint(1000, 4000)).toBe('weaker');
  });
});
