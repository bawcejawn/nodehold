import { describe, expect, it } from 'vitest';
import { STANCES, buildReplay, raidStars, unitDistance, wallArrival, FIELD } from '../../src/game';

describe('raidStars', () => {
  it('gives 0 for a loss and 1 to 3 by margin', () => {
    expect(raidStars(5000, 4000, false)).toBe(0);
    expect(raidStars(4100, 4000, true)).toBe(1);
    expect(raidStars(4800, 4000, true)).toBe(2);
    expect(raidStars(6000, 4000, true)).toBe(3);
  });
});

describe('buildReplay', () => {
  const cases = [
    { attack: 4100, defense: 4000, breached: true },
    { attack: 9000, defense: 3000, breached: true },
    { attack: 2000, defense: 4000, breached: false },
    { attack: 3900, defense: 4000, breached: false },
    { attack: 1250, defense: 1200, breached: true },
  ];

  it('is the same for the same raid', () => {
    const a = buildReplay({ attack: 4100, defense: 4000, stance: 'swarm', breached: true, seed: 'r1' });
    const b = buildReplay({ attack: 4100, defense: 4000, stance: 'swarm', breached: true, seed: 'r1' });
    expect(a).toEqual(b);
  });

  for (const stance of STANCES) {
    for (const c of cases) {
      it(`${stance} ${c.attack} vs ${c.defense} agrees with the result`, () => {
        const s = buildReplay({ ...c, stance, seed: 'x' });
        const alive = s.units.filter((u) => u.diesAt === null);
        if (c.breached) {
          expect(alive.length).toBeGreaterThan(0);
          expect(s.coreFallsAt).not.toBeNull();
          expect(s.walls.some((w) => w.breaksAt !== null)).toBe(true);
          // A survivor reaches the core by the time it falls.
          const u = alive[0]!;
          expect(unitDistance(s, u, s.coreFallsAt as number)).toBeLessThanOrEqual(FIELD.core + 4 + 0.001);
        } else {
          expect(alive.length).toBe(0);
          expect(s.coreFallsAt).toBeNull();
          expect(s.walls.every((w) => w.breaksAt === null)).toBe(true);
        }
        expect(s.stars).toBe(raidStars(c.attack, c.defense, c.breached));
        // Every death has a shot just before it, and fits inside the replay.
        for (const u of s.units) {
          if (u.diesAt === null) continue;
          expect(s.shots.some((x) => x.unit === u.id && x.at < (u.diesAt as number))).toBe(true);
          expect(u.diesAt).toBeLessThan(s.duration);
          expect(u.diesAt).toBeGreaterThan(u.spawnAt);
        }
        expect(s.duration).toBeLessThan(12000);
        expect(wallArrival(s.units[0]!)).toBeGreaterThan(0);
      });
    }
  }
});

describe('base lanes', () => {
  it('Siege comes from the south, Strike from the west, Swarm from all sides', async () => {
    const { BASE_LANES, buildReplay } = await import('../../src/game');
    const at = (stance: 'strike' | 'siege' | 'swarm') =>
      buildReplay({ attack: 3000, defense: 2000, stance, breached: true, seed: 'lanes', lane: BASE_LANES[stance] }).units.map((u) => u.angle);
    for (const a of at('siege')) expect(Math.abs(a - Math.PI / 2)).toBeLessThan(0.6);
    for (const a of at('strike')) expect(Math.abs(a - Math.PI)).toBeLessThan(0.6);
    const swarm = at('swarm');
    expect(Math.max(...swarm) - Math.min(...swarm)).toBeGreaterThan(Math.PI * 1.5);
  });
});
