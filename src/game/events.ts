// Weekly world events: one twist in the Wastes each week, the same for everyone.
// Fixed by the calendar (no random rolls), always free, never bought.
import { DAY_MS, weekId } from './rules';

export type WorldEventId = 'gyms' | 'prime' | 'storm' | 'surge';

export interface WorldEvent {
  id: WorldEventId;
  name: string;
  text: string;
  /** Percent bonus on data shard Core. */
  shardPct: number;
  /** Percent bonus on gym (node gym) Core. */
  gymPct: number;
  /** A Prime stray every day. */
  primeDaily: boolean;
  /** Percent bonus on Overclock Core. */
  overclockPct: number;
}

export const WORLD_EVENTS: readonly WorldEvent[] = [
  { id: 'gyms', name: 'Gym Rush', text: 'Node gyms pay 50% more Core this week.', shardPct: 0, gymPct: 50, primeDaily: false, overclockPct: 0 },
  { id: 'prime', name: 'Prime Week', text: 'A gold Prime stray shows up in the Wastes every day this week.', shardPct: 0, gymPct: 0, primeDaily: true, overclockPct: 0 },
  { id: 'storm', name: 'Block Storm', text: 'Data shards pay double Core this week.', shardPct: 100, gymPct: 0, primeDaily: false, overclockPct: 0 },
  { id: 'surge', name: 'Power Surge', text: 'Overclock pays 50% more Core this week.', shardPct: 0, gymPct: 0, primeDaily: false, overclockPct: 50 },
];

/** The event running on this day number. */
export function worldEventFor(day: number): WorldEvent {
  return WORLD_EVENTS[weekId(day) % WORLD_EVENTS.length] as WorldEvent;
}

/** This week's event, when it ends, and what comes next. */
export function worldEventInfo(day: number): { event: WorldEvent; endsAt: number; next: WorldEvent } {
  const w = weekId(day);
  return {
    event: worldEventFor(day),
    endsAt: ((w + 1) * 7 - 3) * DAY_MS,
    next: WORLD_EVENTS[(w + 1) % WORLD_EVENTS.length] as WorldEvent,
  };
}

/** Apply an event's percent bonus to a Core amount. */
export function withEventBonus(core: number, pct: number): number {
  return Math.floor((core * (100 + pct)) / 100);
}
