// Battle helpers for API tests: a plan that wins (the best of the crew waves) and one that loses.
import { type BattleSetup, CREW_SIDES, type Drop, crewWave, simulate } from '../../src/game';

/** The crew wave from the side that does the most damage. */
export function bestDrops(setup: BattleSetup): Drop[] {
  let best: { drops: Drop[]; score: number } | null = null;
  for (const side of CREW_SIDES) {
    const drops = crewWave(setup, side);
    const r = simulate(setup, drops);
    const score = r.stars * 1000 + r.destruction;
    if (!best || score > best.score) best = { drops, score };
  }
  return best!.drops;
}

/** One lone Mite: never wins. */
export const LOSING_DROPS: Drop[] = [{ kind: 'swarm', x: -1, y: 3, n: 1, at: 0 }];
