import type { ModBuilding, Power, UnitKind } from '../game';
import { PRACTICE } from './practice/mode';

// Thin client for the Nodehold API. The server decides every outcome.

export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/**
 * Call the game API. A POST that hits "stale" (the base changed under it: a build finished, a raid landed,
 * income ticked) is retried once with the fresh revision, so one-tab players never see that message.
 */
export async function api<T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  try {
    return await call<T>(method, path, body);
  } catch (e) {
    if (!(e instanceof ApiFailure) || e.code !== 'stale' || method !== 'POST') throw e;
    let retry = body;
    if (body && typeof body === 'object' && 'revision' in body) {
      const me = await call<{ player: { revision: number } }>('GET', '/me');
      retry = { ...(body as Record<string, unknown>), revision: me.player.revision };
    }
    return call<T>(method, path, retry);
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    if (PRACTICE) {
      const { practiceFetch } = await import('./practice/backend');
      res = await practiceFetch(method, path, body === undefined ? undefined : JSON.stringify(body));
    } else {
      res = await fetch(`/api${path}`, {
        method,
        credentials: 'same-origin',
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    }
  } catch {
    throw new ApiFailure(0, 'offline', 'Could not reach the game server. Check your connection and try again.');
  }
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new ApiFailure(
      res.status,
      typeof data.error === 'string' ? data.error : 'error',
      typeof data.message === 'string' ? data.message : 'Something went wrong. Please try again.',
      data,
    );
  }
  return data as T;
}

export type BuildingType = 'node_core' | 'generator' | 'vault' | 'walls' | 'turrets' | 'raid_camp' | 'pulse_beacon';
export type Stance = 'strike' | 'siege' | 'swarm';

export interface MeResponse {
  now: number;
  resetAt: number;
  periodId: string;
  seasonId: string;
  flags: Record<string, boolean>;
  unreadReports: number;
  checkedInToday: boolean;
  daily: DailyView;
  drillDone: boolean;
  overclock: { readyAt: number; core: number };
  event: { id: 'gyms' | 'prime' | 'storm' | 'surge'; name: string; text: string; endsAt: number; next: { id: string; name: string; text: string } };
  rookieUntil: number | null;
  introDone: boolean;
  mods: {
    picks: { building: ModBuilding; level: number; choice: 0 | 1 }[];
    pending: { building: ModBuilding; level: number }[];
    bonuses: { attackPct: number; defensePct: number; salvagePct: number; protectPct: number };
  };
  power: Power;
  layout: {
    walls: { x: number; y: number }[];
    turrets: { x: number; y: number }[];
    towers?: { x: number; y: number }[];
    mines?: { x: number; y: number }[];
    max: { walls: number; turrets: number; towers: number; mines: number };
    bonus: Record<Stance, number>;
  };
  units: {
    kind: UnitKind;
    name: string;
    role: 'raider' | 'defender';
    text: string;
    level: number;
    copies: number;
    equipped: boolean;
    next: { copies: number; core: number } | null;
    form: number;
    formName: string;
  }[];
  rank: { rank: number; pending: number[]; pendingCore: number; pendingPulse: number; nextReward: number };
  starBonus: { stars: number; goal: number; claimed: boolean; reward: { core: number; pulse: number } };
  league: { trophies: number; id: string; name: string; bonusPct: number; next: { name: string; min: number } | null };
  army: { ready: number; training: number };
  nextCrewRaidAt: number | null;
  builders: { total: number; busy: number; nextAt: number | null; builds: { type: BuildingType; level: number; doneAt: number }[] };
  fork: { forks: number; badge: string | null; can: boolean; unlockAt: number; max: number; coreBp: number; attackPct: number };
  player: {
    id: string;
    name: string;
    wallet: string | null;
    sectorId: number;
    home: { x: number; y: number };
    core: number;
    pulse: number;
    seasonPulse: number;
    coreUpdatedAt: number;
    pulseUpdatedAt: number;
    corePerHour: number;
    pulsePerHour: number;
    boostBp: { producerBp: number; beaconBp: number; totalBp: number };
    vault: { capacity: number; protectPct: number };
    levels: Record<BuildingType, number>;
    raidRange: number;
    raidsLeft: number;
    scoutMovesLeft: number;
    scout: { x: number; y: number };
    shieldEndsAt: number | null;
    newbieShieldEndsAt: number | null;
    raidShieldEndsAt: number | null;
    streak: number;
    streakShieldTokens: number;
    adoptedProducerId: string | null;
    canChangeProducer: boolean;
    skin: string;
    firstRaidWin: boolean;
    revision: number;
  };
}

export interface MissionView {
  index: number;
  id: string;
  title: string;
  goal: number;
  progress: number;
  done: boolean;
  claimed: boolean;
  rewardCore: number;
  rewardPulse: number;
}

export interface DailyView {
  missions: MissionView[];
  bonus: { index: number; ready: boolean; claimed: boolean; rewardCore: number; rewardPulse: number };
  counters: { upgrades: number; moves: number; scouted: number; raids: number; wins: number; counter_wins: number };
}

export interface DrillResponse {
  ok: boolean;
  winner: 'attacker' | 'defender';
  stars: number;
  destruction: number;
  rewardCore: number;
  firstWin: boolean;
}

export interface BuildingView {
  type: BuildingType;
  name: string;
  level: number;
  effect: string;
  nextEffect: string | null;
  nextCost: number | null;
  canUpgrade: boolean;
  blockedBy: 'max_level' | 'node_core_gate' | 'not_enough_core' | null;
  upgrading: { level: number; doneAt: number } | null;
  buildSeconds: number | null;
  builderFree: boolean;
}

export interface BaseResponse extends MeResponse {
  buildings: BuildingView[];
}

export interface MapBase {
  id: string;
  name: string;
  x: number;
  y: number;
  isYou: boolean;
  house: boolean;
  skin: string;
  shielded: boolean;
  shieldEndsAt: number | null;
  inRange: boolean;
  revengeRaidId: string | null;
  wanted?: boolean;
  intel: {
    walls: number;
    turrets: number;
    nodeCore: number;
    mix: 'walls_heavy' | 'turrets_heavy' | 'balanced';
    defenseBonusPct: number;
    layoutPct: Record<Stance, number>;
    stockpile: 'light' | 'fair' | 'heavy';
    shielded: boolean;
    expiresAt: number;
    hint: { stance: Stance; strength: 'stronger' | 'even' | 'weaker' }[];
  } | null;
}

export interface MapResponse {
  sectorId: number;
  size: number;
  you: { id: string; home: { x: number; y: number } };
  scout: { x: number; y: number; movesLeft: number };
  range: number;
  raidsLeft: number;
  caches: { x: number; y: number }[];
  cacheRewardCore: number;
  landmarks: { name: string; x: number; y: number }[];
  bases: MapBase[];
}

export interface Report {
  id: string;
  unread: boolean;
  createdAt: number;
  revengeAvailable: boolean;
  role: 'attacker' | 'defender';
  raidId: string;
  opponentId: string;
  opponentName: string;
  stance: Stance;
  revenge: boolean;
  winner: 'attacker' | 'defender';
  attack: number;
  defense: number;
  lootCore: number;
  lootPulse: number;
  defenseRewardCore: number;
  defenderShieldEndsAt: number | null;
  revengeUntil: number | null;
  stars?: number;
  destruction?: number;
  trophies?: number;
  leagueBonusCore?: number;
  /** Rival crew raids: the side of your base they came in from. */
  from?: 'west' | 'south' | 'east' | 'north';
}

export interface RaidResponse {
  ok: boolean;
  replayed: boolean;
  refunded?: boolean;
  /** Your first lost raid each day did not use the attempt. */
  secondChance?: boolean;
  bounty?: number;
  report: Omit<Report, 'id' | 'unread' | 'createdAt' | 'revengeAvailable'>;
}

export interface ProducersResponse {
  asOf: number | null;
  stale: boolean;
  producers: { id: string; name: string; vhp: number; boostBp: number; featured: boolean }[];
}

export interface LeadersResponse {
  board: string;
  season?: string;
  rows: { rank: number; id: string; name: string; pulse: number; you?: boolean; adopters?: number }[];
}

export interface ShopResponse {
  skins: { id: string; name: string; unlock: string; unlocked: boolean; equipped: boolean }[];
  flags: Record<string, boolean>;
  purchasesOpen: boolean;
  notes: { core: string; weeklyPrize: string };
}

export function newIdempotencyKey(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export interface RivalNode {
  id: string;
  name: string;
  isYou: boolean;
  house: boolean;
  forkBadge: string | null;
  trophies: number;
  league: string;
  badge: string | null;
  strength: number;
  attack: number;
  defense: number;
  rating: number | null;
  raidedYouThisWeek: number;
  coreTakenThisWeek: number;
  wanted: boolean;
  seasonRating: number;
  seasonRank: number | null;
  winsThisWeek: number;
  revengeRaidId: string | null;
  beatable: boolean;
  shielded: boolean;
  growing: boolean;
  locked: boolean;
  at: { x: number; y: number } | null;
}

export interface RivalsResponse {
  weekEndsAt: number;
  you: { strengthRank: number; weekRank: number; rating: number; strength: number };
  byStrength: RivalNode[];
  ladder: (RivalNode & { weekRank: number; title: string | null })[];
  nemesis: RivalNode | null;
  wanted: RivalNode | null;
  wantedBounty: number;
  season: {
    number: number;
    endsAt: number;
    ladder: RivalNode[];
    lastResult: { number: number; rank: number; rating: number; title: string | null } | null;
  };
}

export interface IndexResponse {
  pages: {
    id: 'raiders' | 'defenders' | 'prime';
    name: string;
    prime: boolean;
    core: number;
    title: string;
    claimed: boolean;
    found: number;
    total: number;
    full: boolean;
    entries: { kind: UnitKind; name: string; role: 'raider' | 'defender'; found: boolean }[];
  }[];
  found: number;
  total: number;
  titles: string[];
  nextPrime: { inDays: number; kind: UnitKind; name: string; zone: number } | null;
}
