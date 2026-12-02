// The "next goal" pointer: always one clear, useful thing to do next.
import type { DefenseMix, Stance } from './combat';
import { attackPower, stancePct } from './combat';
import { MAX_LEVEL, upgradeCost } from './buildings';

export type GoalScreen = 'base' | 'world';

export interface Goal {
  id: string;
  text: string;
  screen: GoalScreen;
  /** A tile in the Wastes to walk to. */
  target?: { x: number; y: number };
  /** A custom event to fire after switching screens (for example, open the mod picker). */
  event?: string;
}

export interface GoalInput {
  modsPending: number;
  rankPending: number;
  missionsReady: number;
  core: number;
  raidCampLevel: number;
  nodeCoreLevel: number;
  attackPct: Record<Stance, number>;
  raidsLeft: number;
  /** A base in the Wastes you can beat today, if any. */
  raidTarget?: { name: string; x: number; y: number } | null;
  unitReady: string | null;
  upgrade: { name: string } | null;
  world: {
    energy: number;
    nextGym: { stage: number; name: string; defense: number; mix: DefenseMix; x: number; y: number } | null;
    stray: { name: string; x: number; y: number } | null;
    shard: { x: number; y: number } | null;
    shardsLeft: number;
  } | null;
}

const STANCES: Stance[] = ['strike', 'siege', 'swarm'];

/** Best attack this Raid Camp level can bring against a mix, with bonuses. */
export function bestAttack(level: number, mix: DefenseMix, attackPct: Record<Stance, number>): number {
  return Math.max(...STANCES.map((s) => Math.floor((attackPower(level, stancePct(s, mix)) * (100 + attackPct[s])) / 100)));
}

export function nextGoal(g: GoalInput): Goal {
  if (g.modsPending > 0) return { id: 'mod', text: 'Pick your new node mod', screen: 'base', event: 'nodehold:mods' };
  if (g.rankPending > 0) return { id: 'rank', text: 'Collect your Node Rank reward', screen: 'base', event: 'nodehold:rank' };
  if (g.missionsReady > 0) return { id: 'missions', text: 'Collect a finished mission reward', screen: 'base' };
  const w = g.world;
  if (w?.stray) return { id: 'stray', text: `A stray ${w.stray.name} is in the Wastes. Go recruit it`, screen: 'world', target: w.stray };
  if (w?.nextGym) {
    const gym = w.nextGym;
    const canWin = bestAttack(g.raidCampLevel, gym.mix, g.attackPct) > gym.defense;
    if (canWin && w.energy > 0) {
      return { id: 'gym', text: `Beat gym ${gym.stage}: ${gym.name}`, screen: 'world', target: { x: gym.x, y: gym.y } };
    }
    if (!canWin && g.raidCampLevel < MAX_LEVEL) {
      const need = g.raidCampLevel + 1;
      if (need <= g.nodeCoreLevel && g.core >= upgradeCost(need)) {
        return { id: 'camp', text: `Upgrade Raid Camp to level ${need} to take on gym ${gym.stage}`, screen: 'base' };
      }
    }
  }
  if (g.unitReady) return { id: 'unit', text: `Level up your ${g.unitReady}`, screen: 'base' };
  if (w && w.shardsLeft > 0 && w.shard) {
    return { id: 'shard', text: `${w.shardsLeft} data shard${w.shardsLeft === 1 ? '' : 's'} left in the Wastes today`, screen: 'world', target: w.shard };
  }
  if (g.upgrade) return { id: 'upgrade', text: `Upgrade your ${g.upgrade.name}`, screen: 'base' };
  if (g.raidsLeft > 0 && g.raidTarget) {
    return { id: 'raid', text: `Raid ${g.raidTarget.name} in the Wastes (${g.raidsLeft} left today)`, screen: 'world', target: { x: g.raidTarget.x, y: g.raidTarget.y } };
  }
  return { id: 'wait', text: 'Your node is working. Come back after the reset for new shards, strays and raids', screen: 'base' };
}
