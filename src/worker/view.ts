import {
  BUILDING_NAMES,
  BUILDING_TYPES,
  OVERCLOCK_COOLDOWN_MS,
  unitForm,
  unitFormName,
  periodDay,
  withEventBonus,
  worldEventInfo,
  ROOKIE_MS,
  nodeRank,
  pendingRanks,
  rankRewardCore,
  rankRewardPulse,
  type BuildingType,
  beaconPulsePerHour,
  checkUpgrade,
  effectLine,
  generatorCorePerHour,
  scoutRange,
  vaultCapacity,
  vaultProtectPct,
  type ModPick,
  type OwnedUnit,
  type Layout,
  layoutBonus,
  maxPieces,
  UNITS,
  combinePower,
  unitLevelCost,
  modBonuses,
  pendingMods,
  protectWithMods,
  FORK_UNLOCK_NODE_CORE,
  MAX_FORKS,
  canFork,
  forkAttackPct,
  forkBadge,
  forkCoreBp,
  type Build,
  STAR_BONUS_GOAL,
  starBonusReward,
  leagueOf,
  nextLeague,
  builderCount,
  nextBuilderAt,
  buildSeconds,
  type ArmyState,
  nextRivalRaidAt,
  TROOP_KINDS,
} from '../game';
import { activeShieldEndsAt, type ScoutRow, resetInfo, scoutMovesLeft } from './common';
import type { Env } from './env';
import { readFlags, seasonId } from './flags';
import { type BoostInfo, type PlayerRow, boostsFor, raidsLeft } from './player';
import { shortAddress } from './wallet';
import { type DailyRow, dailyView } from './daily';

export interface MeExtras {
  daily: DailyRow;
  drillDone: boolean;
  overclockAt: number;
  milestones: Set<string>;
  mods: ModPick[];
  units: OwnedUnit[];
  layout: Layout;
  builds: Build[];
  stars: { stars: number; claimed: boolean };
  army: ArmyState;
}

export function levelOf(p: PlayerRow, type: BuildingType): number {
  return p[`${type}_lvl` as const];
}

/** Everything the top bar and Base screen need. Exact Core is only ever shown to its owner. */
export function meView(p: PlayerRow, boost: BoostInfo, scout: ScoutRow, env: Env, now: number, unread: number, extras: MeExtras) {
  const boosts = boostsFor(p, boost);
  const { resetAt, periodId } = resetInfo(now);
  return {
    now,
    resetAt,
    periodId,
    seasonId: seasonId(env),
    flags: readFlags(env),
    unreadReports: unread,
    checkedInToday: p.last_seen_period_id === periodId,
    daily: dailyView(periodId, extras.daily, p.node_core_lvl),
    drillDone: extras.drillDone,
    overclock: {
      readyAt: extras.overclockAt + OVERCLOCK_COOLDOWN_MS,
      core: withEventBonus(generatorCorePerHour(p.generator_lvl), worldEventInfo(periodDay(periodId)).event.overclockPct),
    },
    event: (() => {
      const e = worldEventInfo(periodDay(periodId));
      return { id: e.event.id, name: e.event.name, text: e.event.text, endsAt: e.endsAt, next: { id: e.next.id, name: e.next.name, text: e.next.text } };
    })(),
    introDone: extras.milestones.has('intro'),
    rank: (() => {
      const levels = Object.fromEntries(BUILDING_TYPES.map((t) => [t, levelOf(p, t)])) as Record<BuildingType, number>;
      const rank = nodeRank(levels);
      const pending = pendingRanks(rank, extras.milestones);
      return {
        rank,
        pending,
        pendingCore: pending.reduce((s, r) => s + rankRewardCore(r), 0),
        pendingPulse: pending.reduce((s, r) => s + rankRewardPulse(r), 0),
        nextReward: rankRewardCore(rank + 1),
      };
    })(),
    rookieUntil: p.created_at + ROOKIE_MS > now ? p.created_at + ROOKIE_MS : null,
    mods: {
      picks: extras.mods,
      pending: pendingMods(Object.fromEntries(BUILDING_TYPES.map((t) => [t, levelOf(p, t)])) as Record<BuildingType, number>, extras.mods),
      bonuses: modBonuses(extras.mods),
    },
    power: combinePower(modBonuses(extras.mods), extras.units, forkAttackPct(p.forks ?? 0)),
    layout: { ...extras.layout, max: maxPieces(p.walls_lvl, p.turrets_lvl, p.node_core_lvl), bonus: layoutBonus(extras.layout) },
    units: extras.units.map((u) => ({ ...u, ...UNITS[u.kind], next: unitLevelCost(u.level), form: unitForm(u.level), formName: unitFormName(u.kind, u.level) })),
    starBonus: { stars: extras.stars.stars, goal: STAR_BONUS_GOAL, claimed: extras.stars.claimed, reward: starBonusReward(p.node_core_lvl) },
    league: (() => {
      const t = p.trophies ?? 0;
      const l = leagueOf(t);
      const nx = nextLeague(t);
      return { trophies: t, id: l.id, name: l.name, bonusPct: l.bonusPct, next: nx ? { name: nx.name, min: nx.min } : null };
    })(),
    /** The next planned rival crew raid (a countdown on the Base). Crews skip it while you are shielded. */
    nextCrewRaidAt: nextRivalRaidAt(p.id, now),
    /** Troops ready and in training, so the guide and the raid button can tell when the army is empty. */
    army: { ready: TROOP_KINDS.reduce((sum, k) => sum + extras.army.troops[k], 0), training: extras.army.queue.length },
    builders: { total: builderCount(p.node_core_lvl), busy: extras.builds.length, nextAt: nextBuilderAt(p.node_core_lvl), builds: extras.builds },
    fork: { forks: p.forks ?? 0, badge: forkBadge(p.forks ?? 0), can: canFork(p.node_core_lvl, p.forks ?? 0), unlockAt: FORK_UNLOCK_NODE_CORE, max: MAX_FORKS, coreBp: forkCoreBp(p.forks ?? 0), attackPct: forkAttackPct(p.forks ?? 0) },
    player: {
      id: p.id,
      name: p.display_name,
      wallet: p.koinos_address ? shortAddress(p.koinos_address) : null,
      sectorId: p.sector_id,
      home: { x: p.x, y: p.y },
      core: p.core,
      pulse: p.pulse,
      seasonPulse: p.season_pulse,
      coreUpdatedAt: p.core_updated_at,
      pulseUpdatedAt: p.pulse_updated_at,
      corePerHour: generatorCorePerHour(p.generator_lvl),
      pulsePerHour: beaconPulsePerHour(p.pulse_beacon_lvl),
      boostBp: boosts,
      vault: { capacity: vaultCapacity(p.vault_lvl), protectPct: protectWithMods(vaultProtectPct(p.vault_lvl), combinePower(modBonuses(extras.mods), extras.units, forkAttackPct(p.forks ?? 0)).protectPct) },
      levels: Object.fromEntries(BUILDING_TYPES.map((t) => [t, levelOf(p, t)])) as Record<BuildingType, number>,
      raidRange: scoutRange(p.raid_camp_lvl),
      raidsLeft: raidsLeft(p),
      scoutMovesLeft: scoutMovesLeft(scout),
      scout: { x: scout.x, y: scout.y },
      shieldEndsAt: activeShieldEndsAt(p, now),
      newbieShieldEndsAt: p.newbie_shield_ends_at > now ? p.newbie_shield_ends_at : null,
      raidShieldEndsAt: p.shield_ends_at > now ? p.shield_ends_at : null,
      streak: p.streak,
      streakShieldTokens: p.streak_shield_tokens,
      adoptedProducerId: p.adopted_producer_id,
      canChangeProducer: !(p.adopted_producer_id && p.adopted_period_id === periodId),
      skin: p.equipped_skin,
      firstRaidWin: p.first_raid_win === 1,
      revision: p.revision,
    },
  };
}

export function buildingsView(p: PlayerRow, builds: Build[] = []) {
  const free = builds.length < builderCount(p.node_core_lvl);
  return BUILDING_TYPES.map((type) => {
    const level = levelOf(p, type);
    const check = checkUpgrade(type, level, p.node_core_lvl, p.core);
    const b = builds.find((x) => x.type === type);
    return {
      upgrading: b ? { level: b.level, doneAt: b.doneAt } : null,
      buildSeconds: level < 8 ? buildSeconds(level + 1) : null,
      builderFree: free,
      type,
      name: BUILDING_NAMES[type],
      level,
      effect: effectLine(type, level),
      nextEffect: level < 8 ? effectLine(type, level + 1) : null,
      nextCost: check.ok ? check.cost : (check.cost ?? null),
      canUpgrade: check.ok,
      blockedBy: check.ok ? null : check.reason,
    };
  });
}
