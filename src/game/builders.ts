// Builders and upgrade timers. Early levels are quick, later ones take a while. Never sold, never skipped with money.
import type { BuildingType } from './buildings';

/** Seconds an upgrade takes, by the level it reaches. Level 2 is instant so new players see progress at once. */
const BUILD_SECONDS: Record<number, number> = { 2: 0, 3: 30, 4: 120, 5: 600, 6: 1800, 7: 3600, 8: 7200 };

export function buildSeconds(toLevel: number): number {
  return BUILD_SECONDS[toLevel] ?? 0;
}

/** Two builders to start, one more at Node Core 4 and at Node Core 7. */
export function builderCount(nodeCoreLevel: number): number {
  return 2 + (nodeCoreLevel >= 4 ? 1 : 0) + (nodeCoreLevel >= 7 ? 1 : 0);
}

export function nextBuilderAt(nodeCoreLevel: number): number | null {
  return nodeCoreLevel < 4 ? 4 : nodeCoreLevel < 7 ? 7 : null;
}

export interface Build {
  type: BuildingType;
  level: number;
  doneAt: number;
}
