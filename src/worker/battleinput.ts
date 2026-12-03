// Read and check a played battle from a request (raids, gyms, the drill): drops, boosts and the end time.
// The server runs the same battle and its result counts.
import { BATTLE_MAX_S, type BattleResult, type BattleSetup, type Boost, type Drop, checkBoosts, checkDrops, simulate } from '../game';
import { ApiError } from './common';

/** Read the client's troop drops. Anything odd is rejected later by checkDrops. */
export function parseDrops(raw: unknown[]): Drop[] {
  if (raw.length > 40) throw new ApiError(400, 'bad_drops', 'Too many drops.');
  return raw.map((item) => {
    const o = (item ?? {}) as Record<string, unknown>;
    const d: Drop = { kind: o.kind as Drop['kind'], x: Number(o.x), y: Number(o.y), n: Number(o.n) };
    if (o.at !== undefined && o.at !== null) d.at = Number(o.at);
    return d;
  });
}

export function parseBoosts(raw: unknown): Boost[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 4) throw new ApiError(400, 'bad_drops', 'Bad boosts.');
  return raw.map((b) => {
    const o = (b ?? {}) as Record<string, unknown>;
    return { kind: o.kind as Boost['kind'], x: Number(o.x), y: Number(o.y), at: Number(o.at) };
  });
}

export function parseEndAt(raw: unknown): number | undefined {
  if (raw === undefined || raw === null) return undefined;
  const endAt = Number(raw);
  if (!Number.isFinite(endAt) || endAt < 0 || endAt > BATTLE_MAX_S) throw new ApiError(400, 'bad_drops', 'Bad battle end.');
  return endAt;
}

export interface PlayedBattle {
  battle: { setup: BattleSetup; drops: Drop[]; boosts?: Boost[]; endAt?: number };
  result: BattleResult;
}

/** Check the drops and boosts in a request body against a setup, and run the battle. */
export function playBattle(setup: BattleSetup, body: Record<string, unknown>): PlayedBattle {
  if (!Array.isArray(body.drops)) throw new ApiError(400, 'bad_drops', 'Drop at least one squad.');
  const drops = parseDrops(body.drops);
  const problem = checkDrops(setup, drops);
  if (problem) throw new ApiError(400, 'bad_drops', problem);
  const boosts = parseBoosts(body.boosts);
  const boostProblem = checkBoosts(boosts);
  if (boostProblem) throw new ApiError(400, 'bad_drops', boostProblem);
  const endAt = parseEndAt(body.endAt);
  const result = simulate(setup, drops, undefined, { boosts, endAt });
  return { battle: { setup, drops, ...(boosts.length ? { boosts } : {}), ...(endAt !== undefined ? { endAt } : {}) }, result };
}
