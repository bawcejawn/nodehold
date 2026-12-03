// Building milestones and the unlock track: what each next level gives you.
import { BUILDING_NAMES, BUILDING_TYPES, type BuildingType, MAX_LEVEL, checkUpgrade, upgradeCost } from './buildings';
import { MOD_BUILDINGS } from './perks';
import { TROOP_INFO, TROOP_KINDS, TROOP_UNLOCK } from './battle';
import { builderCount } from './builders';
import { FORK_UNLOCK_NODE_CORE } from './fork';
import { mineCount, towerCount } from './layout';

/** What each Node Core level brings that is new (troops, defenses, builders, Hard Fork). */
export function nodeCoreBrings(level: number): string[] {
  const out: string[] = [];
  for (const k of TROOP_KINDS) if (TROOP_UNLOCK[k] === level && level > 1) out.push(`New troop: ${TROOP_INFO[k].name}`);
  const towers = towerCount(level) - towerCount(level - 1);
  if (towers > 0) out.push(towerCount(level) === 1 ? 'New defense: Arc Tower' : `+${towers} Arc Tower`);
  const mines = mineCount(level) - mineCount(level - 1);
  if (mines > 0) out.push(mineCount(level - 1) === 0 ? `New defense: ${mines} Mines` : `+${mines} Mines`);
  if (level > 1 && builderCount(level) > builderCount(level - 1)) out.push('+1 builder');
  if (level === FORK_UNLOCK_NODE_CORE) out.push('Hard Fork');
  return out;
}

/** Every Node Core level and what it brings, for the full ladder. */
export function nodeCoreLadder(): { level: number; brings: string[] }[] {
  const out: { level: number; brings: string[] }[] = [];
  for (let l = 1; l <= MAX_LEVEL; l++) {
    const brings = l === 1 ? ['Sparks, Rams and Mites', 'Walls and Turrets', `${builderCount(1)} builders`] : nodeCoreBrings(l);
    if (l > 1) brings.push(`Other buildings can reach level ${l}`);
    out.push({ level: l, brings });
  }
  return out;
}

/** One-time bonus the first time a building reaches these levels. */
export const BUILDING_MILESTONES: Readonly<Record<number, { core: number; pulse: number }>> = {
  4: { core: 400, pulse: 3 },
  8: { core: 5000, pulse: 15 },
};

export function milestoneAt(level: number): { core: number; pulse: number } | null {
  return BUILDING_MILESTONES[level] ?? null;
}

export function milestoneKey(type: BuildingType, level: number): string {
  return `bm:${type}:${level}`;
}

/** Plain-language list of what reaching `level` on this building opens up (besides its normal stat boost). */
export function levelUnlocks(type: BuildingType, level: number): string[] {
  const out: string[] = [];
  const m = milestoneAt(level);
  if (m) out.push(`Milestone: +${m.core.toLocaleString('en-US')} Core and +${m.pulse} Pulse`);
  if ((MOD_BUILDINGS as readonly string[]).includes(type)) out.push('Pick a new mod');
  if (type === 'walls') out.push('+2 wall pieces for your layout');
  if (type === 'turrets') out.push('+1 turret for your layout');
  if (type === 'node_core' && level <= MAX_LEVEL) out.push(...nodeCoreBrings(level), `Other buildings can reach level ${level}`);
  if (level === 3 || level === 6) out.push('A new look on your base');
  return out;
}

export interface UnlockStep {
  type: BuildingType;
  name: string;
  level: number;
  cost: number;
  unlocks: string[];
  /** Has a milestone bonus. */
  milestone: boolean;
}

/** The next few upgrades that open something, cheapest first, always including the nearest milestone. Buildings stuck behind Node Core are left out. */
export function unlockTrack(levels: Record<BuildingType, number>, count = 3): UnlockStep[] {
  const steps: UnlockStep[] = [];
  for (const t of BUILDING_TYPES) {
    const lvl = levels[t];
    if (lvl >= MAX_LEVEL) continue;
    const check = checkUpgrade(t, lvl, levels.node_core, Number.MAX_SAFE_INTEGER);
    if (!check.ok) continue;
    const next = lvl + 1;
    const unlocks = levelUnlocks(t, next);
    if (unlocks.length === 0) continue;
    steps.push({ type: t, name: BUILDING_NAMES[t], level: next, cost: upgradeCost(next), unlocks, milestone: milestoneAt(next) !== null });
  }
  // Milestones first among equal costs, then cheapest.
  steps.sort((a, b) => a.cost - b.cost || Number(b.milestone) - Number(a.milestone) || BUILDING_TYPES.indexOf(a.type) - BUILDING_TYPES.indexOf(b.type));
  const top = steps.slice(0, count);
  // Always keep the nearest milestone in sight.
  const ms = steps.find((st) => st.milestone);
  if (ms && !top.includes(ms) && top.length === count) top[count - 1] = ms;
  return top;
}
