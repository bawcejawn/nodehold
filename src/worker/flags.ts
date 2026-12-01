import type { Env } from './env';

/**
 * Money-related feature flags. Every flag is false unless the environment says
 * exactly "true". They stay false at launch, until a lawyer has reviewed them
 * and Carl turns them on himself.
 */
export interface Flags {
  VHP_PURCHASES_ENABLED: boolean;
  COSMETICS_PURCHASES_ENABLED: boolean;
  SEASON_PASS_ENABLED: boolean;
  WEEKLY_PRIZE_ENABLED: boolean;
}

export const DEFAULT_FLAGS: Readonly<Flags> = Object.freeze({
  VHP_PURCHASES_ENABLED: false,
  COSMETICS_PURCHASES_ENABLED: false,
  SEASON_PASS_ENABLED: false,
  WEEKLY_PRIZE_ENABLED: false,
});

function on(value: string | undefined): boolean {
  return value === 'true';
}

export function readFlags(env: Partial<Env>): Flags {
  return {
    VHP_PURCHASES_ENABLED: on(env.VHP_PURCHASES_ENABLED),
    COSMETICS_PURCHASES_ENABLED: on(env.COSMETICS_PURCHASES_ENABLED),
    SEASON_PASS_ENABLED: on(env.SEASON_PASS_ENABLED),
    WEEKLY_PRIZE_ENABLED: on(env.WEEKLY_PRIZE_ENABLED),
  };
}

export function seasonId(env: Partial<Env>): string {
  const id = (env.SEASON_ID ?? '').trim();
  return id === '' ? 'preseason' : id;
}

export function sponsorNames(env: Partial<Env>): string[] {
  return (env.SPONSOR_PRODUCER_NAMES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
    .slice(0, 2);
}
