// Hard Fork: restart your node from level 1 for a small permanent bonus. Optional, never required.
// Keeps units, Node Index, titles, base looks, Pulse and rank rewards already collected (they do not pay twice).

export const FORK_UNLOCK_NODE_CORE = 8;
export const MAX_FORKS = 5;
/** Core income bonus per fork, in basis points (+5% each). */
export const FORK_CORE_BP = 500;
/** Attack bonus per fork, in percent (+2% each). */
export const FORK_ATTACK_PCT = 2;
/** Core you restart with, and a shield so nobody farms a fresh fork. */
export const FORK_START_CORE = 500;
export const FORK_SHIELD_MS = 24 * 3_600_000;

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

export function forkCoreBp(forks: number): number {
  return FORK_CORE_BP * Math.max(0, Math.min(MAX_FORKS, forks));
}

export function forkAttackPct(forks: number): number {
  return FORK_ATTACK_PCT * Math.max(0, Math.min(MAX_FORKS, forks));
}

/** Badge shown on boards: "Fork II". Null before the first fork. */
export function forkBadge(forks: number): string | null {
  const f = Math.max(0, Math.min(MAX_FORKS, forks));
  return f > 0 ? `Fork ${ROMAN[f]}` : null;
}

export function canFork(nodeCoreLevel: number, forks: number): boolean {
  return nodeCoreLevel >= FORK_UNLOCK_NODE_CORE && forks < MAX_FORKS;
}
