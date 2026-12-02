// Free cosmetic skins (outline section 6). Cosmetic only: they never change power.

export interface SkinDef {
  id: string;
  name: string;
  unlock: string;
}

export const DEFAULT_SKIN = 'default';

export const SKINS: readonly SkinDef[] = [
  { id: 'default', name: 'Standard', unlock: 'Everyone starts with this one.' },
  { id: 'ember', name: 'Ember', unlock: 'Reach a 3-day streak.' },
  { id: 'aurora', name: 'Aurora', unlock: 'Reach a 7-day streak.' },
  { id: 'circuit', name: 'Circuit', unlock: 'Upgrade Node Core to level 3.' },
  { id: 'obsidian', name: 'Obsidian', unlock: 'Upgrade Node Core to level 5.' },
  { id: 'bastion', name: 'Bastion', unlock: 'Win your first defense.' },
  { id: 'comet', name: 'Comet', unlock: 'Win your first raid.' },
  { id: 'season_halo', name: 'Signal Halo', unlock: 'Finish a season in the top 3 nearby.' },
  { id: 'season_crown', name: 'Prime Crown', unlock: 'Finish a season #1 nearby.' },
];

export interface UnlockFacts {
  streak: number;
  nodeCoreLevel: number;
  firstDefenseWin: boolean;
  firstRaidWin: boolean;
}

/** Skin ids the player has earned (not counting the default). */
export function earnedSkins(f: UnlockFacts): string[] {
  const out: string[] = [];
  if (f.streak >= 3) out.push('ember');
  if (f.streak >= 7) out.push('aurora');
  if (f.nodeCoreLevel >= 3) out.push('circuit');
  if (f.nodeCoreLevel >= 5) out.push('obsidian');
  if (f.firstDefenseWin) out.push('bastion');
  if (f.firstRaidWin) out.push('comet');
  return out;
}
