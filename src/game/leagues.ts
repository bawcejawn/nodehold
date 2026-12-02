// Trophies and leagues: win stars to climb, lose trophies when your attack fails or your base falls.
// Higher leagues pay a league bonus on every win, paid by the game (never taken from the other player).

export interface League {
  id: string;
  name: string;
  min: number;
  /** Extra Core on a win, in percent of the loot. */
  bonusPct: number;
}

export const LEAGUES: readonly League[] = [
  { id: 'copper', name: 'Copper League', min: 0, bonusPct: 0 },
  { id: 'bronze', name: 'Bronze League', min: 100, bonusPct: 5 },
  { id: 'silver', name: 'Silver League', min: 300, bonusPct: 10 },
  { id: 'gold', name: 'Gold League', min: 600, bonusPct: 15 },
  { id: 'platinum', name: 'Platinum League', min: 1000, bonusPct: 20 },
  { id: 'diamond', name: 'Diamond League', min: 1500, bonusPct: 25 },
  { id: 'prime', name: 'Prime League', min: 2200, bonusPct: 30 },
];

export function leagueOf(trophies: number): League {
  let best = LEAGUES[0]!;
  for (const l of LEAGUES) if (trophies >= l.min) best = l;
  return best;
}

export function nextLeague(trophies: number): League | null {
  return LEAGUES.find((l) => l.min > trophies) ?? null;
}

/**
 * Trophies after an attack. Stars win trophies (more for beating someone above you);
 * no stars costs the attacker a few. The defender moves the other way. Never below 0.
 */
export function trophyChange(stars: number, attacker: number, defender: number): { attacker: number; defender: number } {
  const tilt = Math.max(-5, Math.min(5, Math.round((defender - attacker) / 50)));
  if (stars > 0) {
    const gain = Math.max(1, stars * 8 + tilt);
    return { attacker: gain, defender: -Math.min(defender, gain) };
  }
  const loss = Math.max(1, 6 - tilt);
  return { attacker: -Math.min(attacker, loss), defender: loss };
}

/** League bonus Core on a win. */
export function leagueBonus(trophies: number, loot: number): number {
  return Math.floor((loot * leagueOf(trophies).bonusPct) / 100);
}
