// Player-facing copy from NODEHOLD_OUTLINE.md section 1. Keep it plain and honest.

export const TAGLINE = 'Grow your node. Raid nearby bases. Core stays in the game.';

export const SMALL_PRINT =
  'Free to play. No fees to enter. Core stays in the game and cannot be cashed out. Other players can take only a capped share of unprotected Core and Pulse, never your real VHP or wallet.';

export const HOW_IT_WORKS: readonly { title: string; body: string }[] = [
  { title: 'Play free', body: 'Open Nodehold and play as a guest. Your base is already making Core.' },
  {
    title: 'Upgrade',
    body: 'Spend Core to upgrade a building: Node Core, Generator, Vault, Walls, Turrets, Raid Camp, or Pulse Beacon.',
  },
  {
    title: 'Scout and raid',
    body: 'Open the map. Tap an adjacent tile to move your scout. When you are in range of a neighbor, tap that base, pick a stance (Strike, Siege, or Swarm), and send a raid. Their base defends itself; you do not wait for them.',
  },
  {
    title: 'Come back later',
    body: 'Read the report: Core earned, who raided you, and whether your shield is up. Then upgrade once and raid once more if you have attempts left.',
  },
];

export const STANCE_LINES = {
  strike: 'Strike beats walls-heavy.',
  siege: 'Siege beats turrets-heavy.',
  swarm: 'Swarm beats a balanced base.',
} as const;

export const PULSE_NOTE =
  'Pulse is in-game Power. It is not VHP and cannot be cashed out. Wallets are never raided: other players can only take a capped share of in-game Core and Pulse.';

export const DELEGATION_NOTE =
  'Like a producer? You can support them by delegating VHP in your own wallet, outside the game. Nodehold never does this for you and never moves your VHP.';
