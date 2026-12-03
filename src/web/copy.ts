// Player-facing copy from NODEHOLD_OUTLINE.md section 1. Keep it plain and honest.

export const TAGLINE = 'Grow your node. Raid nearby bases. Core stays in the game.';

export const SMALL_PRINT =
  'Free to play. No fees to enter. Core stays in the game and cannot be cashed out. Other players can take only a capped share of unprotected Core and Pulse, never your real VHP or wallet.';

export const HOW_IT_WORKS: readonly { title: string; body: string }[] = [
  { title: 'Play free', body: 'Open Nodehold and play as a guest. Your base is already making Core.' },
  {
    title: 'Upgrade',
    body: 'Spend Core to upgrade a building: Node Core, Generator, Vault, Walls, Turrets, Raid Camp, or Pulse Beacon. Upgrades take a short time and need a free builder.',
  },
  {
    title: 'Train troops',
    body: 'Train Sparks, Rams and Mites in the Raid Camp card on your Base. Sparks hit anything, Rams go for turrets and smash walls, Mites slip over walls. Troops you drop in a raid are used up.',
  },
  {
    title: 'Raid',
    body: 'Open Explore and tap Attack nearest base, or walk into a base. Drop your troops on the glowing squares around it and fire ⚡ Surge and ✺ EMP. Half the base is a star, the Core is a star, everything is a star. More destroyed means more loot.',
  },
  {
    title: 'Defend',
    body: 'Rival crews attack your base while you are away. Place your Walls and Turrets in Base layout and tap Test to see which side is weak. Watch every defense in Rivals.',
  },
  {
    title: 'Gyms and Explore',
    body: 'Gyms are 40 bases along the roads of the Wastes. Each lends you a full camp of troops, so your own army is not spent; a win costs 1 of 5 gym energy, which refills over time. Shards ◆ pay Core once a day. Glitch Hunters guard gold shards: if one catches you, you are stunned for a moment.',
  },
  {
    title: 'Trophies, Pulse and units',
    body: 'Trophies go up when you win stars and when your base holds, and down when you lose. More trophies put you in a higher league, which adds a bonus to raid loot. Pulse is in-game Power that ranks you on the season ladder. It is not VHP and can never be cashed out. Units are helpers you find in Explore. Your squad holds up to 3 of each role, for attack, defense or loot bonuses, and you level them up with copies and Core.',
  },
  {
    title: 'Come back later',
    body: 'You get 3 raids a day, new missions and new shards. Your first lost raid each day does not count against them. They refill at the daily reset. Collect your Core before your Vault fills up.',
  },
];

export const PULSE_NOTE =
  'Pulse is in-game Power. It is not VHP and cannot be cashed out. Wallets are never raided: other players can only take a capped share of in-game Core and Pulse.';

export const DELEGATION_NOTE =
  'Like a producer? You can support them by delegating VHP in your own wallet, outside the game. Nodehold never does this for you and never moves your VHP.';
