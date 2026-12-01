// The Fork Wastes: a solo campaign of 40 abandoned fork outposts.
// Uses the same stance and attack math as raids. Nothing is taken from any player.
import { type DefenseMix, type Stance, attackPower, stancePct } from './combat';
import { raidStars } from './replay';

export const CAMPAIGN_STAGES = 40;
export const CAMPAIGN_ENERGY_MAX = 5;
/** One energy comes back every 20 minutes. */
export const CAMPAIGN_ENERGY_MS = 20 * 60_000;

export const CAMPAIGN_ZONES = ['Orphan Flats', 'Stale Ridge', 'Reorg Canyon', 'Genesis Rift'] as const;

const FIRST = ['Rust', 'Shard', 'Null', 'Hollow', 'Static', 'Cinder', 'Drift', 'Fault', 'Ash', 'Glitch', 'Silt', 'Ember', 'Husk'];
const SECOND = ['Relay', 'Gate', 'Spire', 'Cache', 'Bastion', 'Array', 'Den', 'Socket', 'Hub', 'Tower', 'Vault', 'Bridge', 'Mast'];
const WARDENS = ['Orphan Warden', 'Ridge Warden', 'Canyon Warden', 'Rift Warden'];
const MIXES: DefenseMix[] = ['walls_heavy', 'turrets_heavy', 'balanced'];

export interface CampaignStage {
  stage: number;
  name: string;
  zone: string;
  boss: boolean;
  mix: DefenseMix;
  defense: number;
  /** Core for the first win. Each extra star the first time pays a quarter more. */
  rewardCore: number;
  /** Pulse for the first win (bosses pay more). */
  rewardPulse: number;
}

function checkStage(stage: number): void {
  if (!Number.isInteger(stage) || stage < 1 || stage > CAMPAIGN_STAGES) throw new RangeError(`no campaign stage ${stage}`);
}

export function isCampaignStage(stage: number): boolean {
  return Number.isInteger(stage) && stage >= 1 && stage <= CAMPAIGN_STAGES;
}

/**
 * Stage 1 falls to a level 1 Raid Camp with any stance. Stage 40 needs a level 8
 * Raid Camp and the right stance. Defense climbs about 230 per stage.
 */
export function campaignStage(stage: number): CampaignStage {
  checkStage(stage);
  const i = stage - 1;
  const boss = stage % 10 === 0;
  return {
    stage,
    name: boss ? (WARDENS[Math.floor(i / 10)] as string) : `${FIRST[(i * 5) % FIRST.length]} ${SECOND[(i * 7 + 3 + Math.floor(i / FIRST.length)) % SECOND.length]}`,
    zone: CAMPAIGN_ZONES[Math.floor(i / 10)] as string,
    boss,
    mix: MIXES[i % 3] as DefenseMix,
    // Balanced bases have a weaker counter (+15% instead of +25%), so they are a little lower.
    defense: Math.floor(((600 + 230 * i) * (i % 3 === 2 ? 115 : 125)) / 1250) * 10,
    rewardCore: 80 + 40 * stage + (boss ? 400 : 0),
    rewardPulse: boss ? 10 : 2,
  };
}

export interface CampaignOutcome {
  winner: 'attacker' | 'defender';
  attack: number;
  defense: number;
  mix: DefenseMix;
  stars: number;
}

export function resolveCampaign(raidCampLevel: number, stance: Stance, stage: number, attackBonusPct = 0): CampaignOutcome {
  const s = campaignStage(stage);
  const attack = Math.floor((attackPower(raidCampLevel, stancePct(stance, s.mix)) * (100 + attackBonusPct)) / 100);
  const winner = attack > s.defense ? 'attacker' : 'defender';
  return { winner, attack, defense: s.defense, mix: s.mix, stars: raidStars(attack, s.defense, winner === 'attacker') };
}

/** Reward for raising a stage from oldStars to newStars (first win and each new star pay once). */
export function campaignReward(stage: number, oldStars: number, newStars: number): { core: number; pulse: number } {
  const s = campaignStage(stage);
  if (newStars <= oldStars) return { core: 0, pulse: 0 };
  let core = 0;
  let pulse = 0;
  for (let star = oldStars + 1; star <= newStars; star++) {
    if (star === 1) {
      core += s.rewardCore;
      pulse += s.rewardPulse;
    } else {
      core += Math.floor(s.rewardCore / 4);
      pulse += 1;
    }
  }
  return { core, pulse };
}

/** A stage opens once the one before it has at least one star. */
export function stageUnlocked(stage: number, starsByStage: ReadonlyMap<number, number>): boolean {
  if (!isCampaignStage(stage)) return false;
  return stage === 1 || (starsByStage.get(stage - 1) ?? 0) > 0;
}

/** Energy right now from the last saved value. A player with no row starts full. */
export function campaignEnergy(saved: { energy: number; at: number } | null, now: number): { energy: number; nextAt: number | null } {
  if (!saved) return { energy: CAMPAIGN_ENERGY_MAX, nextAt: null };
  const gained = Math.max(0, Math.floor((now - saved.at) / CAMPAIGN_ENERGY_MS));
  const energy = Math.min(CAMPAIGN_ENERGY_MAX, saved.energy + gained);
  if (energy >= CAMPAIGN_ENERGY_MAX) return { energy, nextAt: null };
  return { energy, nextAt: saved.at + (gained + 1) * CAMPAIGN_ENERGY_MS };
}

/** The row to save after spending one energy. Keeps partial refill progress. */
export function spendCampaignEnergy(saved: { energy: number; at: number } | null, now: number): { energy: number; at: number } | null {
  const cur = campaignEnergy(saved, now);
  if (cur.energy <= 0) return null;
  if (cur.energy >= CAMPAIGN_ENERGY_MAX || !saved) return { energy: cur.energy - 1, at: now };
  const gained = Math.floor((now - saved.at) / CAMPAIGN_ENERGY_MS);
  return { energy: cur.energy - 1, at: saved.at + gained * CAMPAIGN_ENERGY_MS };
}
