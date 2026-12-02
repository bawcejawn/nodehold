// The goal bar: one tap to the best next thing to do.
import { useEffect, useState } from 'react';
import { useCoachStep } from './coach';
import { BUILDING_NAMES, MAX_LEVEL, type Point, buildWorld, nextGoal, suggestUpgrade, upgradeCost, zoneOf } from '../game';
import type { DefenseMix, UnitKind } from '../game';
import { api } from './api';
import { useGame } from './game';
import { play } from './sfx';

interface BaseLite {
  name: string;
  x: number;
  y: number;
  locked: boolean;
  growing: boolean;
  shielded: boolean;
  revengeRaidId: string | null;
  intel: { hint: { strength: string }[] } | null;
}

interface CampaignLite {
  stages: { stage: number; name: string; mix: DefenseMix; defense: number; stars: number; unlocked: boolean }[];
  energy: number;
  openGates: number;
  shards: { x: number; y: number }[];
  strays: { x: number; y: number; kind: UnitKind }[];
}

const world = buildWorld();
const UNIT_NAMES: Record<UnitKind, string> = {
  dart: 'Spark Dart',
  ram: 'Breach Ram',
  mite: 'Mite Swarm',
  relay: 'Relay Drone',
  bulwark: 'Bulwark Bot',
  sentry: 'Arc Sentry',
  crab: 'Patch Crab',
  mirror: 'Mirror Node',
};

/** A walk target waiting for the Explore screen to open. */
let pendingTarget: Point | null = null;
/** Send the player to Explore and walk them to a point (used by Rivals). */
export function queueWalk(p: Point, go: (s: 'world') => void) {
  pendingTarget = p;
  go('world');
  window.setTimeout(() => window.dispatchEvent(new Event('nodehold:goto')), 60);
}

export function takeGoalTarget(): Point | null {
  const t = pendingTarget;
  pendingTarget = null;
  return t;
}

export function GoalBar() {
  const { me, liveCore, screen, go } = useGame();
  const [camp, setCamp] = useState<CampaignLite | null>(null);
  const [rivals, setRivals] = useState<BaseLite[]>([]);
  const revision = me?.player.revision ?? 0;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener('nodehold:world', bump);
    return () => window.removeEventListener('nodehold:world', bump);
  }, []);
  useEffect(() => {
    let live = true;
    api<CampaignLite>('GET', '/campaign')
      .then((c) => live && setCamp(c))
      .catch(() => undefined);
    api<{ bases: BaseLite[] }>('GET', '/world/bases')
      .then((b) => live && setRivals(b.bases))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [revision, screen, tick]);
  const coach = useCoachStep();
  if (!me) return null;
  // While the getting-started guide shows, it is the one goal. Two pointers at once is confusing.
  if (coach && screen !== 'world') return null;
  const firstRaid = coach !== null && (coach.id === 'scout' || coach.id === 'raid');

  const p = me.player;
  const open = camp?.openGates ?? 0;
  const gym = camp?.stages.find((s) => s.unlocked && s.stars === 0) ?? null;
  const gymPos = gym ? (world.gyms[gym.stage - 1] as Point) : null;
  const stray = camp?.strays.find((s) => zoneOf(s.y) <= open) ?? null;
  const shards = camp?.shards.filter((s) => zoneOf(s.y) <= open) ?? [];
  const unit = me.units.find((u) => u.equipped && u.next && u.copies >= u.next.copies && liveCore >= u.next.core) ?? null;
  const sug = suggestUpgrade({ levels: p.levels, corePerHour: p.corePerHour, core: liveCore, vaultCapacity: p.vault.capacity });
  const sugAffordable = sug && p.levels[sug.type] < MAX_LEVEL && liveCore >= upgradeCost(p.levels[sug.type] + 1);
  // Revenge first, then any base you can beat.
  const beatable = rivals.filter((b) => !b.locked && !b.growing && !b.shielded && b.intel?.hint.some((h) => h.strength === 'stronger'));
  const raidTarget = beatable.find((b) => b.revengeRaidId) ?? beatable[0] ?? null;
  const missionsReady = me.daily.missions.filter((m) => m.done && !m.claimed).length + (me.daily.bonus.ready ? 1 : 0);

  const picked = nextGoal({
    modsPending: me.mods.pending.length,
    rankPending: me.rank.pending.length,
    missionsReady,
    core: liveCore,
    raidCampLevel: p.levels.raid_camp,
    nodeCoreLevel: p.levels.node_core,
    attackPct: me.power.attackPct,
    raidsLeft: p.raidsLeft,
    raidTarget,
    unitReady: unit ? UNIT_NAMES[unit.kind] : null,
    upgrade: sugAffordable && sug ? { name: BUILDING_NAMES[sug.type] } : null,
    world: camp
      ? {
          energy: camp.energy,
          nextGym: gym && gymPos ? { stage: gym.stage, name: gym.name, defense: gym.defense, mix: gym.mix, x: gymPos.x, y: gymPos.y } : null,
          stray: stray ? { name: UNIT_NAMES[stray.kind], x: stray.x, y: stray.y } : null,
          shard: shards[0] ?? null,
          shardsLeft: shards.length,
        }
      : null,
  });

  // During the guide's raid steps, point at a base to raid.
  const goal =
    firstRaid && raidTarget && p.raidsLeft > 0
      ? { id: 'raid', text: `Walk to ${raidTarget.name} and raid it`, screen: 'world' as const, target: { x: raidTarget.x, y: raidTarget.y } }
      : picked;

  function follow() {
    play('tap');
    if (goal.target) pendingTarget = goal.target;
    if (screen !== goal.screen) go(goal.screen);
    window.setTimeout(() => {
      if (goal.event) window.dispatchEvent(new Event(goal.event));
      if (goal.target) window.dispatchEvent(new Event('nodehold:goto'));
    }, 60);
  }

  return (
    <button type="button" className={`goal-bar goal-${goal.id}`} onClick={follow}>
      <span className="goal-kicker">Next goal</span>
      <span className="goal-text">{goal.text}</span>
      <span className="goal-arrow" aria-hidden="true">
        ➜
      </span>
    </button>
  );
}
