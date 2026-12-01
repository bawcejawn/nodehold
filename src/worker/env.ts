export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  SESSION_SECRET?: string;
  KOINOS_RPC_URL?: string;
  KOINOS_VHP_CONTRACT_ID?: string;
  PRODUCERS_JSON?: string;
  VHP_PURCHASES_ENABLED?: string;
  COSMETICS_PURCHASES_ENABLED?: string;
  SEASON_PASS_ENABLED?: string;
  WEEKLY_PRIZE_ENABLED?: string;
  SEASON_ID?: string;
  SPONSOR_PRODUCER_NAMES?: string;
}

export interface Vars {
  playerId: string;
  now: number;
}

export type AppEnv = { Bindings: Env; Variables: Vars };
