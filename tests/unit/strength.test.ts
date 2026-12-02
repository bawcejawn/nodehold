import { describe, expect, it } from 'vitest';
import { nodeStrength } from '../../src/game';

const zero = { strike: 0, siege: 0, swarm: 0 };
const base = { raidCampLevel: 1, wallsLevel: 1, turretsLevel: 1, attackPct: zero, defensePct: 0, layoutPct: zero };

describe('Strength', () => {
  it('a new node starts at attack 1,000 and defense 1,400', () => {
    expect(nodeStrength(base)).toEqual({ attack: 1000, defense: 1400, power: 240 });
  });

  it('every source of power raises it', () => {
    const start = nodeStrength(base).power;
    expect(nodeStrength({ ...base, raidCampLevel: 2 }).power).toBeGreaterThan(start);
    expect(nodeStrength({ ...base, wallsLevel: 2 }).power).toBeGreaterThan(start);
    expect(nodeStrength({ ...base, turretsLevel: 2 }).power).toBeGreaterThan(start);
    expect(nodeStrength({ ...base, attackPct: { ...zero, siege: 3 } }).power).toBeGreaterThan(start);
    expect(nodeStrength({ ...base, defensePct: 2 }).power).toBeGreaterThan(start);
    expect(nodeStrength({ ...base, layoutPct: { strike: 6, siege: 6, swarm: 6 } }).power).toBeGreaterThan(start);
  });

  it('attack uses your best stance; defense averages the layout over stances', () => {
    const s = nodeStrength({ ...base, attackPct: { strike: 3, siege: 10, swarm: 1 }, layoutPct: { strike: 9, siege: 0, swarm: 3 } });
    expect(s.attack).toBe(1100);
    expect(s.defense).toBe(1456);
  });
});
