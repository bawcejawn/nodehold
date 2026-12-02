// Your army: train troops in the Raid Camp with Core, then spend them in attacks.
// Training takes a short time, one troop after another. There are no paid speed-ups.
import type { TroopKind } from './battle';

export type Troops = Record<TroopKind, number>;

export interface ArmyState {
  troops: Troops;
  /** Troops in training, in order, each with the time it is ready. */
  queue: { kind: TroopKind; at: number }[];
}

/** Camp space each troop takes. */
export const TROOP_SPACE: Troops = { strike: 2, siege: 6, swarm: 1 };
/** Seconds to train one. */
export const TRAIN_SECONDS: Troops = { strike: 15, siege: 45, swarm: 6 };
const TRAIN_BASE_CORE: Troops = { strike: 12, siege: 45, swarm: 5 };
/** Every new node starts with a small army. */
export const STARTER_TROOPS: Troops = { strike: 5, siege: 1, swarm: 8 };
export const MAX_QUEUE = 120;

export function campCapacity(raidCampLevel: number): number {
  return 20 + 10 * Math.max(1, raidCampLevel);
}

/** Core to train one troop. Stronger camps train stronger troops, which cost a little more. */
export function trainCost(kind: TroopKind, raidCampLevel: number): number {
  return Math.round((TRAIN_BASE_CORE[kind] * (4 + Math.max(1, raidCampLevel) - 1)) / 4);
}

export function spaceOf(t: Troops): number {
  return t.strike * TROOP_SPACE.strike + t.siege * TROOP_SPACE.siege + t.swarm * TROOP_SPACE.swarm;
}

export function spaceUsed(a: ArmyState): number {
  return spaceOf(a.troops) + a.queue.reduce((s, q) => s + TROOP_SPACE[q.kind], 0);
}

/** Move every troop that finished training into the army. */
export function settleArmy(a: ArmyState, now: number): ArmyState {
  const troops = { ...a.troops };
  const queue = a.queue.filter((q) => {
    if (q.at > now) return true;
    troops[q.kind]++;
    return false;
  });
  return { troops, queue };
}

/** Add n troops to the end of the training line. */
export function enqueue(a: ArmyState, kind: TroopKind, n: number, now: number): ArmyState {
  const queue = [...a.queue];
  let at = queue.length ? Math.max(now, queue[queue.length - 1]!.at) : now;
  for (let i = 0; i < n; i++) {
    at += TRAIN_SECONDS[kind] * 1000;
    queue.push({ kind, at });
  }
  return { troops: { ...a.troops }, queue };
}

/** Take spent troops out of the army. */
export function spendTroops(a: ArmyState, used: Troops): ArmyState {
  return {
    troops: { strike: a.troops.strike - used.strike, siege: a.troops.siege - used.siege, swarm: a.troops.swarm - used.swarm },
    queue: a.queue,
  };
}

export function parseArmy(row: { strike: number; siege: number; swarm: number; queue: string } | null): ArmyState {
  if (!row) return { troops: { ...STARTER_TROOPS }, queue: [] };
  let queue: ArmyState['queue'] = [];
  try {
    const q = JSON.parse(row.queue) as ArmyState['queue'];
    if (Array.isArray(q)) queue = q.filter((x) => x && typeof x.at === 'number' && (x.kind === 'strike' || x.kind === 'siege' || x.kind === 'swarm'));
  } catch {
    /* empty queue */
  }
  return { troops: { strike: row.strike, siege: row.siege, swarm: row.swarm }, queue };
}
